/*
 * A DSPi behind a DSPi Link hub, as the console page sees it: a `state` to
 * read, `set` to change it, and events when something else changed it.
 *
 * `known` is the settings block the device holds as far as we know. A change
 * on the page only edits `state`; flush() encodes it, compares it with
 * `known` and sends the commands that make the device match, one at a time.
 * While a slider moves, whatever was overtaken is simply never sent.
 */

import { LinkStatus, decodeNotifyPacket, decodePlatform, decodeStatusFrame, commandAddress, isRetryableStatus, statusFrameLength } from "@dspi/link";
import { describeProblem } from "../problems.js";
import { PART_NO, decodeCaps, decodeDisplay, decodeMacro, decodeNoun, decodePage, decodePart, decodePins, decodeRemote, encodeDisplay, encodeMacroHead, encodePage, encodePart, encodeRemote, encodeStep, whyNot } from "./controls.js";
import { makeBackup, readBackup, restoreBackup } from "./backup.js";
import { CATALOG, rec0 } from "./page.js";
import { FIELDS, WIRE_BYTES, WIRE_VERSION, copy, decode, encode, patch, payload, same, sideEffects, utf8 } from "./wire.js";

const ID = { platform: 0x0120, name: 0x0124, params: 0x0240, save: 0x0210, load: 0x0211, presetName: 0x0213, directory: 0x0215, saveState: 0x0221, sources: 0x0313, sourceName: 0x0312, spdifPin: 0x0322, spdifOn: 0x0327, i2sPin: 0x0330, i2sRate: 0x0332, i2sOn: 0x0334, rtaConfig: 0x0920, rtaCentres: 0x0922, rtaBands: 0x0923, rtaStop: 0x0929, genConfig: 0x0940, genStatus: 0x0941, genStart: 0x0948, genStop: 0x0949, levels: 0x0910 };
/* Control surfaces. */
const CS = { caps: 0x0a10, noun: 0x0a11, status: 0x0a12, name: 0x0a21, pins: 0x0a22, part: 0x0a23, learned: 0x0a31, learn: 0x0a32, unlearn: 0x0a33, remote: 0x0a34, macroHead: 0x0a51, macro: 0x0a53, macroStep: 0x0a54, fire: 0x0a58, trigger: 0x0a5a, auxOn: 0x0a60, auxLevel: 0x0a61, auxAll: 0x0a62, display: 0x0a70, page: 0x0a74 };
const PENDING = 0x16, SLOTS = 16, PAGES = 16, MACROS = 8;
const EVT = { presetLoaded: 0x04, sourceName: 0x0f, deviceName: 0x10, sources: 0x16, saveState: 0x18, learned: 0x0a, test: 0x07, rta: 0x0d, aux: 0x0c, pins: 0x11 };
const SOURCE_NAMES = ["USB", "S/PDIF", "I2S", "ADAT", "S/PDIF 2", "S/PDIF 3", "S/PDIF 4", "Bluetooth", "AirPlay", "VBAN"];
/* The switch of each input that has one, and the command for its pin. */
const SWITCH = { 1: [ID.spdifOn, ID.spdifPin], 2: [ID.i2sOn, ID.i2sPin] };
const PRESETS = 10, METER_SLOT = 0, METER_HZ = 15, RTA_SLOT = 1, RTA_HZ = 12, TEST_SLOT = 2, TEST_HZ = 5;
const OUTS_AT = 2; // The page counts channels from the two inputs on, DSPi outputs from 0.
/* The page's test signals and DSPi's numbers for them. */
const SIGNAL = { pink: 3, sweep: 4, tone: 0, check: 14 };
const TEST_MS = 300000;
/* How long after our last command our own echoes are trusted to be the final word. */
const SETTLE_MS = 300, RETRY_MS = 12, MAX_TRIES = 40;
/* DSPi answers nothing while it writes flash: after a preset save, and at any moment when it saves
   its settings by itself. The hub reports each request that meets this as timed out. */
const QUIET_TRIES = 15, QUIET_MS = 100;
/* Runs a job for each item, a few at a time: the bridge takes four requests at once. */
async function each(items, job) {
  const left = [...items];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (left.length) await job(left.shift());
  }));
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (b) => new TextDecoder().decode(b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));

/** An error whose message is already a sentence for the screen. */
const say = (message) => Object.assign(new Error(message), { plain: true });

/** Why the device refused, in words. */
function refusal(status) {
  if (status === LinkStatus.DENIED) return "This browser may watch this DSPi but not change it.";
  if (status === LinkStatus.LOCKED) return "Another app is changing this DSPi. Try again in a moment.";
  if (status === LinkStatus.TIMEOUT) return "The DSPi didn't answer in time.";
  return "The DSPi didn't accept that change, so it was put back.";
}

export class LiveDevice {
  live = true;
  state = null;
  dirty = false;
  load = [0, 0];
  wiring = { pins: {}, rate: 0 };
  test = { on: false };
  taken = false;
  centres = [];

  /**
   * @param client A ready LinkClient.
   * @param device The DeviceInfo to control.
   * @param on `change(reset)` after a change from outside, `problem(text)` when something failed.
   */
  constructor(client, device, on) {
    this.client = client;
    this.handle = device.handle;
    this.device = device;
    this.on = on;
    this.known = null;
    this.echoes = [];
    this.recent = new Map();
    this.meters = null;
    this.gone = false;
    this.info = { link: `DSPi Link, ${client.hub?.hub.name ?? "hub"}`, audio: device.fw ?? "", serial: device.serial };
    this.stops = [
      client.on("poll", (f) => f.handle === this.handle && f.slot === METER_SLOT && this.onMeters(f.payload)),
      client.on("poll", (f) => f.handle === this.handle && f.slot === RTA_SLOT && this.onBands(f.payload)),
      client.on("poll", (f) => f.handle === this.handle && f.slot === TEST_SLOT && this.onTestStatus(f.payload)),
      client.on("notify", (f) => f.handle === this.handle && this.onNotify(f)),
      client.on("resync", (f) => f.handle === this.handle && this.reload()),
    ];
  }

  /** Reads everything and starts the meters. Throws when the device cannot be shown. */
  async start() {
    if (this.device.protocol?.major !== 1) throw say("This DSPi's firmware is too old for this page. Update it over USB with DSPi Console.");
    const p = await this.read(ID.platform, 7);
    if (p) {
      const i = decodePlatform(p);
      this.info.audio = `DSPi ${i.fw}${i.fwBeta ? ` beta ${i.fwBeta}` : ""}`;
    }
    const block = await this.readBlock();
    if (!block) throw say("The DSPi didn't send its settings. Check the wiring and try again.");
    if (block[0] !== WIRE_VERSION || block.length !== WIRE_BYTES || block[1] !== 1) throw say(`This page was made for DSPi 1.1.7 beta 4 on an RP2350. This device's settings are in another format (${block[0]}), so nothing was changed.`);
    this.known = block;
    this.state = { v: 5, name: this.device.name, presets: Array(PRESETS).fill(null), preset: 0, cs: [], macros: [], ir: [], pages: [], disp: null, sources: [] };
    this.take(block);
    await this.readLists();
    await this.readTest();
    const { bRequest, wIndex } = commandAddress(ID.levels);
    try {
      await this.client.subscribePolls(this.handle, [{ slot: METER_SLOT, req: bRequest, val: 0, idx: wIndex, len: statusFrameLength(16), hz: METER_HZ }]);
    } catch (e) {
      this.on.problem(`The meters are unavailable. ${describeProblem(e, "hub")}`);
    }
  }

  dispose() {
    this.gone = true;
    clearTimeout(this.settle);
    for (const stop of this.stops) stop();
    if (this.client.state === "ready") this.client.unsubscribePolls(this.handle, [METER_SLOT, RTA_SLOT, TEST_SLOT]).catch(() => {});
  }

  /* ---------- Reading ---------- */
  async read(id, length, address = 0) {
    let busy = 0, quiet = 0;
    while (!this.gone) {
      const { status, payload } = await this.client.get(this.handle, id, length, address);
      if (status === LinkStatus.OK) return payload;
      if (isRetryableStatus(status) && ++busy < 5) await wait(RETRY_MS * 4);
      else if (status === LinkStatus.TIMEOUT && ++quiet < QUIET_TRIES) await wait(QUIET_MS);
      else return null;
    }
    return null;
  }
  readBlock() {
    return this.read(ID.params, WIRE_BYTES);
  }
  async readLists() {
    const dir = await this.read(ID.directory, 5);
    if (dir) {
      const taken = dir[0] | (dir[1] << 8), list = [];
      for (let i = 0; i < PRESETS; i++) {
        const n = (taken >> i) & 1 ? await this.read(ID.presetName, 32, i) : null;
        list.push((taken >> i) & 1 ? { name: (n && text(n)) || `Preset ${i + 1}` } : null);
      }
      this.state.presets = list;
      this.state.preset = dir[4];
    }
    const s = await this.read(ID.sources, 4);
    if (s) {
      // What this board has, and of that what is switched on. I2S is off on a new board.
      const has = s[0] | (s[1] << 8), can = s[2] | (s[3] << 8), list = [];
      for (let i = 0; i < SOURCE_NAMES.length; i++) {
        const on = (can >> i) & 1 || i === this.state.source;
        if (!on && !(SWITCH[i] && (has >> i) & 1)) continue;
        const n = await this.read(ID.sourceName, 32, i), name = (n && text(n)) || SOURCE_NAMES[i];
        list.push(on ? [i, name] : [i, name, 1]);
        const pin = SWITCH[i] && (await this.read(SWITCH[i][1], 1));
        if (pin) this.wiring.pins[i] = pin[0];
      }
      this.state.sources = list;
      const rate = await this.read(ID.i2sRate, 4);
      if (rate) this.wiring.rate = new DataView(rate.buffer, rate.byteOffset).getUint32(0, true);
    }
    const f = await this.read(ID.saveState, 16);
    if (f) this.dirty = (f[0] & 1) !== 0;
  }

  /* Puts a block's settings into the state the page draws. */
  take(block) {
    Object.assign(this.state, decode(block));
  }

  /* Everything again, after a preset load or lost notifications. One at a time. */
  reload() {
    this.again = true;
    this.reloading ??= (async () => {
      try {
        while (this.again && !this.gone) {
          this.again = false;
          const block = await this.readBlock();
          if (this.gone) return;
          if (block?.length !== WIRE_BYTES) continue;
          this.known = block;
          this.echoes = [];
          this.take(block);
          await this.readLists();
          await this.readTest();
          if (this.want) this.analyze(...this.want).catch(() => {});
          if (!this.gone) this.on.change(true);
        }
      } catch (e) {
        if (!this.gone) this.on.problem(describeProblem(e, "DSPi"));
      } finally {
        this.reloading = null;
      }
    })();
    return this.reloading;
  }
  readListsSoon() {
    clearTimeout(this.lists);
    this.lists = setTimeout(async () => {
      if (this.gone) return;
      try {
        await this.readLists();
        if (!this.gone) this.on.change(false);
      } catch {
        // The connection went; the page is about to be replaced.
      }
    }, 60);
  }

  onMeters(bytes) {
    try {
      this.meters = decodeStatusFrame(bytes, 16);
      this.load = [this.meters.cpu0, this.meters.cpu1];
    } catch {
      // A frame cut short; the next one will do.
    }
  }
  /** Level in dBFS for each page channel, or null before the first frame. */
  levels() {
    const m = this.meters;
    return m && [0, 1, 8, 9, 10, 11, 12, 13, 14, 15].map((c) => (m.peaks[c] ? 20 * Math.log10(m.peaks[c] / 32767) : -90));
  }

  /* ---------- Changes from elsewhere ---------- */
  onNotify(frame) {
    if (!this.known || this.busy) return; // While a backup runs, everything is read again at its end.
    const p = decodeNotifyPacket(frame.packet);
    if (!p) return;
    if (p.kind === "bulk_invalidated") return void this.reload();
    if (p.kind === "param_changed") {
      // Our own commands come back too, late enough to undo a newer value
      // while a slider moves, so news about something we just set waits until
      // we have been quiet a moment. It matters even then: the device may have
      // rounded or limited the value. The frame's origin is only a hint (Link
      // spec 8.3), so what we sent decides, not who the hub thinks sent it.
      if (this.justSent(p.wireOffset, p.value.length)) {
        this.echoes.push([p.wireOffset, p.value]);
        this.settleSoon();
      } else if (this.apply([[p.wireOffset, p.value]])) this.on.change(false);
      return;
    }
    if (p.event === EVT.saveState && p.body.length >= 2) {
      const now = (p.body[0] & 1) !== 0;
      if (now !== this.dirty) {
        this.dirty = now;
        this.on.change(false);
      }
    } else if (p.event === EVT.rta && p.body.length >= 12) {
      this.onRtaConfig(p.body);
    } else if (p.event === EVT.test) {
      // Reason 4: it restarts with other settings, which is not a stop.
      if (!(p.body[0] === 0 && p.body[1] === 4)) this.readTest().then(() => this.onTest?.(), () => {});
    } else if (p.event === EVT.learned) {
      this.heard?.(p.body);
    } else if (p.event === EVT.aux && p.body.length >= 4) {
      const c = this.state.cs.find((c) => c.slot === p.body[0]);
      if (c) {
        c.on = p.body[1] !== 0;
        c.lev = Math.round((p.body[2] | (p.body[3] << 8)) / 256);
        this.on.change(false);
      }
    } else if (p.event === EVT.pins) {
      // Someone moved a pin, perhaps on another screen. Our own edits read back by themselves.
      if (this.catalog && !this.editing) this.loadControls().then(() => this.on.change(false), () => {});
    } else if (p.event === EVT.deviceName || p.event === EVT.sourceName || p.event === EVT.sources || p.event === EVT.presetLoaded) {
      if (p.event === EVT.deviceName) this.read(ID.name, 32).then((n) => n && (this.state.name = text(n)), () => {});
      this.readListsSoon();
    }
  }

  /* Brings device news into `known` and the page, keeping edits not sent yet. */
  apply(news) {
    const mine = encode(this.state, this.known), next = this.known.slice();
    for (const [off, bytes] of news) patch(next, off, bytes);
    if (next.every((x, i) => x === this.known[i])) return false;
    const merged = next.slice();
    for (const f of FIELDS) if (!same(f, mine, this.known)) copy(f, mine, merged);
    this.known = next;
    const before = JSON.stringify(decode(mine));
    this.take(merged);
    return JSON.stringify(decode(merged)) !== before;
  }
  justSent(off, length) {
    const now = Date.now();
    for (const [f, at] of this.recent) {
      if (now - at > 2 * SETTLE_MS) this.recent.delete(f);
      else if (off < f.off + f.len && f.off < off + length) return true;
    }
    return false;
  }
  settleSoon() {
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      if (this.gone) return;
      if (this.sending) return this.settleSoon();
      const news = this.echoes;
      this.echoes = [];
      if (this.apply(news)) this.on.change(false);
    }, SETTLE_MS);
  }

  /* ---------- Changes from the page ---------- */
  set(path, value) {
    const k = path.split(".");
    let o = this.state;
    while (k.length > 1) o = o[k.shift()];
    o[k[0]] = value;
    if (path === "name") this.rename(value);
    else this.flush();
  }

  flush() {
    // After this task, so a change to both channels of a pair is one pass.
    this.sending ??= Promise.resolve().then(() => this.send()).finally(() => {
      this.sending = null;
      if (this.echoes.length) this.settleSoon();
    });
  }
  async send() {
    let from = 0, tries = 0, quiet = 0;
    for (;;) {
      if (this.gone || this.client.state !== "ready") return;
      const target = encode(this.state, this.known);
      // On from the last one, so a slider in motion cannot starve the rest.
      let n = FIELDS.findIndex((f, i) => i >= from && !same(f, target, this.known));
      if (n < 0) {
        if (!from) return;
        from = 0;
        continue;
      }
      const f = FIELDS[n];
      this.recent.set(f, Date.now());
      let status;
      try {
        status = (await this.client.set(this.handle, f.id, payload(f, target), f.addr)).status;
      } catch (e) {
        if (!this.gone) this.on.problem(describeProblem(e, "DSPi"));
        return;
      }
      if (this.gone) return;
      if (status === LinkStatus.OK) {
        copy(f, target, this.known);
        sideEffects(f, target, this.known);
        this.recent.set(f, Date.now());
        from = n + 1;
        tries = quiet = 0;
      } else if (isRetryableStatus(status) && tries++ < MAX_TRIES) {
        await wait(RETRY_MS);
      } else if (status === LinkStatus.TIMEOUT && quiet++ < QUIET_TRIES) {
        await wait(QUIET_MS); // Setting a value twice does no harm, so it is sent again.
      } else {
        // Put this one back and go on with the others.
        const now = encode(this.state, this.known);
        copy(f, this.known, now);
        this.take(now);
        this.on.problem(refusal(status));
        this.on.change(false);
        from = n + 1;
        tries = quiet = 0;
      }
    }
  }
  /** Waits until every change has reached the device. */
  async sent() {
    while (this.sending) await this.sending;
  }

  async rename(name) {
    await this.act(ID.name, 0, utf8(name, 31));
  }
  async act(id, address, bytes, once) {
    const status = await this.tell(id, address, bytes, once);
    if (status !== LinkStatus.OK) throw say(refusal(status));
  }
  /* Sends one command and returns DSPi's answer. Without an answer it may have run or not, so it
     is sent again, unless running twice would matter (`once`). */
  async tell(id, address, bytes, once) {
    for (let busy = 0, quiet = 0; ; ) {
      const { status } = await this.client.set(this.handle, id, bytes, address);
      if (isRetryableStatus(status) && ++busy < MAX_TRIES) await wait(RETRY_MS * 4);
      else if (status === LinkStatus.TIMEOUT && !once && ++quiet < QUIET_TRIES) await wait(QUIET_MS);
      else return status;
    }
  }

  async presetSave(slot, name) {
    await this.sent();
    await this.saveSlot(slot);
    if (name && name !== this.state.presets[slot]?.name) await this.act(ID.presetName, slot, utf8(name, 31));
    this.readListsSoon();
  }
  /**
   * Saves the live sound to a slot. DSPi is busy with the save itself, so its answer comes too late
   * for the hub to wait for. It is never just sent again, because each time writes the flash:
   * whether it is done shows in the slot.
   */
  saveSlot(slot) {
    return this.once(ID.save, slot, "The DSPi didn't confirm the save. Look at the list of presets before you go on.");
  }
  /** Loads a slot, in the same way. */
  loadSlot(slot) {
    return this.once(ID.load, slot, "The DSPi didn't confirm that it loaded the preset.");
  }
  async once(id, slot, trouble) {
    for (let n = 0; n < 2; n++) {
      const status = await this.tell(id, slot, undefined, true);
      if (status !== LinkStatus.OK && status !== LinkStatus.TIMEOUT) throw Object.assign(say(refusal(status)), { status });
      for (let k = 0; k < 50; k++) {
        const dir = await this.read(ID.directory, 5), f = await this.read(ID.saveState, 16);
        if (dir && f && dir[4] === slot && ((dir[0] | (dir[1] << 8)) >> slot) & 1 && !(f[0] & 1)) {
          if (id === ID.save && f[2]) throw say("The DSPi couldn't write the preset to its memory. Try again.");
          return;
        }
        await wait(50);
      }
    }
    throw say(trouble);
  }
  async presetName(slot, name) {
    await this.act(ID.presetName, slot, utf8(name, 31));
    this.readListsSoon();
  }
  /** Loads a slot. The device then says its settings changed, which reads them again. */
  async presetLoad(slot) {
    await this.sent();
    await this.loadSlot(slot);
  }

  /** Switches an input on or off. On, it takes its pin; DSPi saves this by itself. */
  async sourceOn(n, on) {
    await this.sent();
    const r = await this.tell(SWITCH[n][0], 0, Uint8Array.of(on ? 1 : 0));
    if (r === LinkStatus.VC_ERR_PIN_IN_USE) throw say(`GPIO ${this.wiring.pins[n]} is in use for something else, so this input can't be turned on.`);
    if (r === LinkStatus.VC_ERR_STATE) throw say("This input is playing. Choose another source first.");
    if (r !== LinkStatus.OK) throw say(refusal(r));
    await this.readLists();
  }
  /** The rate DSPi runs the I2S input at when it makes the clocks, in Hz. */
  async i2sRate(hz) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, hz, true);
    await this.act(ID.i2sRate, 0, b);
    this.wiring.rate = hz;
  }

  /* ---------- Analyzer ----------
     DSPi has one, shared by every app. The last to choose drives; an app whose channel is
     no longer measured says so and leaves it alone (firmware, spectrum_analyser_spec.md 7). */
  /**
   * Measures one of the page's channels, or nothing for null.
   *
   * @param ch The page's channel.
   * @param avg Extra averaging in ms.
   */
  analyze(ch, avg) {
    this.want = ch === null ? null : [ch, avg];
    this.bands = null;
    this.taken = false;
    const mine = this.want;
    this.tuning = (this.tuning ?? Promise.resolve()).catch(() => {}).then(async () => {
      if (this.gone || mine !== this.want) return;
      if (!mine) {
        if (!this.watching) return;
        this.watching = false;
        await this.client.unsubscribePolls(this.handle, [RTA_SLOT]);
        await this.tell(ID.rtaStop, 0, new Uint8Array(0));
        return;
      }
      if (!this.centres.length) {
        const all = [];
        for (const [i, n] of [[0, 64], [1, 10]]) {
          const b = await this.read(ID.rtaCentres, n, i);
          if (!b) throw say("This DSPi's firmware has no analyzer.");
          for (let k = 0; k + 1 < b.length; k += 2) all.push(b[k] | (b[k + 1] << 8));
        }
        this.centres = all;
      }
      const out = ch >= OUTS_AT, bit = out ? ch - OUTS_AT : ch, now = await this.read(ID.rtaConfig, 12);
      const others = this.theirs && now && now[1] === (out ? 1 : 0) ? now[2] | (now[3] << 8) : 0, mask = others | (1 << bit);
      const c = Uint8Array.of(3, out ? 1 : 0, mask & 255, mask >> 8, 10, 0, avg & 255, avg >> 8, 20, 0, 0, 0);
      this.theirs = others !== 0;
      this.asked = c;
      await this.act(ID.rtaConfig, 0, c);
      const { bRequest, wIndex } = commandAddress(ID.rtaBands);
      await this.client.subscribePolls(this.handle, [{ slot: RTA_SLOT, req: bRequest, val: bit, idx: wIndex, len: 82, hz: RTA_HZ }]);
      this.watching = true;
      this.since = Date.now();
    });
    return this.tuning;
  }
  onRtaConfig(b) {
    const a = this.asked;
    if (!a || !this.want || a.every((v, i) => i > 3 || v === b[i])) return;
    this.theirs = true;
    // Still ours if it measures the same side and our channel among others.
    const ours = this.want[0] >= OUTS_AT ? 1 << (this.want[0] - OUTS_AT) : 1 << this.want[0];
    if (b[1] === a[1] && (b[2] | (b[3] << 8)) & ours) return;
    this.taken = true;
    this.bands = null;
    this.watching = false;
    this.client.unsubscribePolls(this.handle, [RTA_SLOT]).catch(() => {});
  }
  onBands(b) {
    if (!this.want || this.taken || b.length < 82 || b[1] !== (this.want[0] >= OUTS_AT ? this.want[0] - OUTS_AT : this.want[0])) return;
    const age = b[4] | (b[5] << 8), n = b[3];
    // A frame from before the last change belongs to another channel or side.
    if (age > Date.now() - this.since) return;
    const level = (at) => this.centres.map((_, k) => (k < n ? (b[at + k] - 243) / 2 : -121.5));
    this.bands = { db: level(8), peak: level(45), at: Date.now() };
  }
  /** The latest measurement in dBFS per band, or null without a fresh one. */
  spectrum() {
    return this.bands && Date.now() - this.bands.at < 1000 ? this.bands : null;
  }

  /* ---------- Test signals ---------- */
  /** Reads what is playing, also when another app started it, and follows it while it plays. */
  async readTest(known) {
    const st = await this.read(ID.genStatus, 16);
    if (!st) return;
    if (st[1] && !known) {
      const c = await this.read(ID.genConfig, 36);
      if (c) this.playing = { outs: Array.from({ length: 8 }, (_, i) => i).filter((i) => ((c[2] | (c[3] << 8)) >> i) & 1).map((i) => i + OUTS_AT) };
    }
    this.onTestStatus(st);
    if (this.test.on && !this.following) {
      this.following = true;
      const { bRequest, wIndex } = commandAddress(ID.genStatus);
      this.client.subscribePolls(this.handle, [{ slot: TEST_SLOT, req: bRequest, val: 0, idx: wIndex, len: 16, hz: TEST_HZ }]).catch(() => {});
    }
  }
  onTestStatus(b) {
    const was = this.test.on, on = b[1] !== 0 || (was && b[10] === 4);
    if (!on) {
      this.test = { on: false };
      if (this.following) {
        this.following = false;
        this.client.unsubscribePolls(this.handle, [TEST_SLOT]).catch(() => {});
      }
    } else {
      const v = new DataView(b.buffer, b.byteOffset), type = Object.keys(SIGNAL).find((k) => SIGNAL[k] === b[2]) ?? "other";
      this.test = { on, type, outs: this.playing?.outs ?? [], ch: b[3] === 0xff ? -1 : b[3] + OUTS_AT, freq: v.getFloat32(12, true) };
    }
    if (was !== on) this.onTest?.();
  }
  /**
   * Plays a signal that DSPi makes itself, in place of the music on those outputs.
   *
   * @param o type: a key of SIGNAL, outs: page channels, level: peak in dBFS, freq: of a tone, in Hz.
   */
  async testStart(o) {
    const b = new Uint8Array(36), v = new DataView(b.buffer), sweep = o.type === "sweep", beeps = o.type === "check";
    b[0] = 1;
    b[1] = SIGNAL[o.type];
    v.setUint16(2, o.outs.reduce((m, i) => m | (1 << (i - OUTS_AT)), 0), true);
    v.setFloat32(8, o.level, true);
    // Everything ends by itself, in case this page is gone before someone stops it.
    v.setUint32(12, sweep ? 10000 : beeps ? 0 : TEST_MS, true);
    v.setUint16(16, sweep ? 1 : beeps ? 3 : 0, true);
    if (sweep || o.type === "tone") v.setFloat32(20, sweep ? 20 : o.freq, true);
    if (sweep) v.setFloat32(24, 20000, true);
    await this.act(ID.genConfig, 0, b);
    // If something plays already, this makes it fade over to the new settings.
    await this.act(ID.genStart, 0, new Uint8Array(0));
    this.playing = { outs: o.outs };
    await this.readTest(true);
  }
  async testStop() {
    await this.act(ID.genStop, 0, new Uint8Array(0));
    for (let n = 0; n < 10; n++) {
      await this.readTest();
      if (!this.test.on) return;
      await wait(RETRY_MS * 2);
    }
  }

  /* ---------- Control surfaces ---------- */
  /** Reads every control, macro, remote button and display page. The first time also what the device can do. */
  async loadControls() {
    if (!this.catalog) {
      const b = await this.read(CS.caps, 51);
      if (!b) throw say("This DSPi's firmware has no control surfaces.");
      const caps = decodeCaps(b), catalog = new Map();
      await each(CATALOG.filter((n) => n < caps.nouns), async (n) => {
        const d = await this.read(CS.noun, 12, n);
        if (d) catalog.set(n, decodeNoun(d));
      });
      this.caps = caps;
      this.catalog = catalog;
    }
    const s = this.state, cat = this.catalog, slots = Array.from({ length: SLOTS }, (_, i) => i), cs = [], macros = [], ir = [], pages = [];
    await each(slots, async (i) => {
      const b = await this.read(CS.part, 24, i), c = b && decodePart(b, i, cat, rec0);
      if (!c) return;
      const n = await this.read(CS.name, 32, i);
      c.name = n ? text(n) : "";
      cs[i] = c;
    });
    await each(slots.slice(0, MACROS), async (i) => {
      const b = await this.read(CS.macro, 132, i), t = b?.[32] ? await this.read(CS.trigger, 54, i) : null;
      macros[i] = b ? decodeMacro(b, i, cat, rec0) : { name: "", steps: [] };
      macros[i].auto = !!t && (t[0] & 1) !== 0;
    });
    const has = (t) => cs.some((c) => c?.t === t);
    if (has("ir")) await each(slots, async (i) => {
      const b = await this.read(CS.remote, 16, i), c = b && decodeRemote(b, i, cat, rec0);
      if (c) ir[i] = c;
    });
    let disp = null;
    if (has("disp")) {
      const b = await this.read(CS.display, 12);
      disp = b && decodeDisplay(b);
      await each(slots.slice(0, PAGES), async (i) => {
        const b = await this.read(CS.page, 24, i), g = b && decodePage(b);
        if (g) pages[i] = { ...g, at: i };
      });
    }
    if (has("aux") || has("dim")) {
      const b = await this.read(CS.auxAll, 48);
      for (const c of cs) if (b && c && /^(aux|dim)$/.test(c.t)) Object.assign(c, { on: b[c.slot] !== 0, lev: b[17 + 2 * c.slot] });
    }
    const st = await this.read(CS.status, 41);
    for (const c of cs) if (c && st) c.fault = (st[4] | (st[5] << 8)) >> c.slot & 1 ? "" : st[6 + c.slot] ? whyNot(st[6 + c.slot]) : "";
    if (disp) disp.home = Math.max(0, pages.filter(Boolean).findIndex((g) => g.at === disp.home));
    Object.assign(s, { cs: cs.filter(Boolean), macros, ir: ir.filter(Boolean), pages: pages.filter(Boolean), disp });
    const open = slots.find((i) => !cs[i]);
    this.freePins = open === undefined ? [] : (await this.pinsFor(open, ["btn"])).btn.free;
  }
  /** The pins DSPi offers each kind of part in a slot. */
  async pinsFor(slot, kinds) {
    const out = {};
    await each(kinds, async (k) => {
      const b = await this.read(CS.pins, 80, (PART_NO[k] << 8) | slot);
      out[k] = b ? decodePins(b) : { free: [], clock: [], shared: [] };
    });
    return out;
  }
  /* One change at a time: DSPi keeps a single result for all of them. */
  edit(steps) {
    const run = async () => {
      this.editing = true;
      try {
        for (const [id, addr, bytes, tag] of steps) await this.editOne(id, addr, bytes, tag);
      } finally {
        try {
          await this.loadControls();
        } finally {
          this.editing = false;
        }
      }
    };
    const p = (this.edits ?? Promise.resolve()).then(run);
    this.edits = p.catch(() => {});
    return p;
  }
  /* Sends one record and waits for DSPi's verdict, which comes after the reply. */
  async editOne(id, addr, bytes, tag) {
    await this.act(id, addr, bytes);
    for (let n = 0; n < 60; n++) {
      const st = await this.read(CS.status, 41);
      if (st && st[0] !== PENDING) {
        if (st[1] === tag && st[0]) throw say(whyNot(st[0]));
        return;
      }
      await wait(RETRY_MS * 2);
    }
    throw say("The DSPi didn't confirm the change in time.");
  }
  saveControl(c) {
    return this.edit([[CS.part, c.slot, encodePart(c, this.catalog), c.slot], [CS.name, c.slot, utf8(c.name || "\0", 31), c.slot]]);
  }
  /** Removes controls, and first the remote buttons and macro steps that need them. */
  removeControls(slots, remotes, macros) {
    return this.edit([
      ...remotes.map((i) => [CS.remote, i, new Uint8Array(16), 0x80 | i]),
      ...macros.flatMap(([i, m]) => this.macroSteps(i, m)),
      ...slots.flatMap((i) => [[CS.part, i, new Uint8Array(24), i], [CS.name, i, new Uint8Array(1), i]]),
    ]);
  }
  /* The steps first and the name and count last, so a macro started meanwhile is never half written. */
  macroSteps(i, m) {
    return [...m.steps.map((t, k) => [CS.macroStep, (k << 8) | i, encodeStep(t, this.catalog), 0x60 | i]), [CS.macroHead, i, encodeMacroHead(m), 0x60 | i]];
  }
  saveMacro(i, m) {
    return this.edit(this.macroSteps(i, m));
  }
  saveRemote(c) {
    return this.edit([[CS.remote, c.slot, encodeRemote(c, this.catalog), 0x80 | c.slot]]);
  }
  removeRemote(slot) {
    return this.removeControls([], [slot], []);
  }
  /** What the display shows: its pages in order, and how it moves through them. */
  saveDisplay(pages, disp) {
    const old = new Map(this.state.pages.map((g) => [g.at, encodePage(g).join()])), steps = [];
    for (let i = 0; i < PAGES; i++) {
      const b = pages[i] ? encodePage(pages[i]) : new Uint8Array(24);
      if (b.join() !== (old.get(i) ?? new Uint8Array(24).join())) steps.push([CS.page, i, b, 0x50 | i]);
    }
    const cfg = encodeDisplay(disp);
    if (cfg.join() !== this.state.disp.raw.join()) steps.push([CS.display, 0, cfg, 0x50]);
    return this.edit(steps);
  }
  async runMacro(i) {
    await this.act(CS.fire, i, new Uint8Array(0), true);
  }
  async setAux(c, on) {
    await this.act(CS.auxOn, c.slot, Uint8Array.of(on ? 1 : 0));
    c.on = on;
  }
  async setAuxLevel(c, percent) {
    await this.act(CS.auxLevel, c.slot, Uint8Array.of(0, percent));
    c.lev = percent;
  }
  /** Waits for a press on a remote: {proto, code}, or null when none came or it was called off. */
  async learn(stop) {
    await this.act(CS.learn, 0, new Uint8Array(0));
    let result;
    this.heard = (b) => {
      result = b;
    };
    try {
      for (let n = 0; n < 46 && !result; n++) {
        await wait(250);
        if (stop.aborted) {
          await this.act(CS.unlearn, 0, new Uint8Array(0));
          return null;
        }
        // Asked for as well, in case notifications are off.
        if (n % 4 === 3 && !result) {
          const b = await this.read(CS.learned, 8);
          if (b && b[0] > 1) result = b;
        }
      }
    } finally {
      this.heard = null;
    }
    return result?.[0] === 2 ? { proto: result[1], code: new DataView(result.buffer, result.byteOffset).getUint32(4, true) } : null;
  }

  /* ---------- Backup ---------- */
  /** Everything this DSPi stores, as {backup, notes}. */
  makeBackup(step) {
    return makeBackup(this, step);
  }
  readBackup(txt) {
    return readBackup(txt);
  }
  restoreBackup(o, what, step) {
    return restoreBackup(this, o, what, step);
  }

  /* ---------- Undo ---------- */
  /** The settings as they stand on the page. */
  mark() {
    return encode(this.state, this.known);
  }
  unchanged(mark) {
    const now = this.mark();
    return FIELDS.every((f) => same(f, mark, now));
  }
  /** Takes back what one step changed, and nothing anyone else changed since. */
  restore(before, after) {
    const now = this.mark();
    for (const f of FIELDS) if (!same(f, before, after)) copy(f, before, now);
    this.take(now);
    this.flush();
  }
  /** Settings from a backup. Presets, controls and names of inputs are not part of it. */
  replace(o) {
    const { s, lim } = JSON.parse(JSON.stringify(o));
    Object.assign(this.state, { s, lim });
    this.flush();
  }
}
