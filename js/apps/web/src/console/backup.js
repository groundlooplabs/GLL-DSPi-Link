/*
 * A whole DSPi in one file, and back.
 *
 * DSPi only hands out the sound that is live, as one block of settings
 * (STORE.ALL_PARAMS). So the presets are loaded one after another and each
 * block is kept as it came, including what this page has no control for.
 * The sound is muted meanwhile, because a preset may bring its own volume,
 * and what was playing is put back at the end, unsaved changes too.
 *
 * DSPi runs block writes, preset loads and saves in the order they were sent
 * (firmware, preset_store.c), so a restore need not wait between them for safety.
 */

import { LinkStatus, isRetryableStatus } from "@dspi/link";
import { WIRE_BYTES, WIRE_VERSION } from "./wire.js";

const KIND = "dspi-backup", FORMAT = 1, SLOTS = 10;
const ID = { params: 0x0240, presetName: 0x0213, directory: 0x0215, recall: 0x0218, saveState: 0x0221, mute: 0x0561, volume: 0x0560, limit: 0x0550, input: 0x0310 };
/* Places in the block: header flags, end of the sound, what a preset recalls, volumes, mute. */
const AT = { flags: 12, device: 5472, recall: 5472, wiring: 5476, input: 5520, limit: 5524, vol: 5540, mute: 5544, lg: 5556, lgEnd: 5572, dacOn: 5572, dacPin: 5574 };
const OWN_WIRING = 8;
/* Device settings outside the block: command, address, length, and whether it is a name. */
const EXTRA = [[0x0124, 0, 32, true], ...[0, 1, 2, 3, 4, 5, 6].map((n) => [0x0312, n, 32, true]), [0x0216, 0, 2], [0x0220, 0, 2], [0x0551, 0, 5], [0x0420, 0, 1], [0x0125, 0, 1]];
/* Controls: kind, how many, command, length, and the tag of DSPi's verdict. */
const CONTROLS = { part: [16, 0x0a23, 24, 0], name: [16, 0x0a21, 32, 0], macro: [8, 0x0a53, 132, 0x60], ir: [16, 0x0a34, 16, 0x80], display: [1, 0x0a70, 12, 0x50], page: [16, 0x0a74, 24, 0x50], trigger: [8, 0x0a5a, 54, 0x70] };
const MACRO_HEAD = 0x0a51, MACRO_STEP = 0x0a54, ARM = 0x0a5c, AUX = [9, 10];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (message) => Object.assign(new Error(message), { plain: true });
const pack = (b) => {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};
const unpack = (t, n) => {
  const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  if (n !== undefined && b.length !== n) throw 0;
  return b;
};
const text = (b) => new TextDecoder().decode(b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));
/* A name as a command takes it: without the padding, or a single zero to clear it. */
const bare = (b) => (b[0] ? b.subarray(0, b.indexOf(0) < 0 ? 31 : Math.min(31, b.indexOf(0))) : new Uint8Array(1));
const eq = (a, b, from = 0, to = a.length) => {
  for (let i = from; i < to; i++) if (a[i] !== b[i]) return false;
  return true;
};
const none = (b) => b.every((x) => x === 0);

/* Sends a command that may safely be sent twice, for as long as the DSPi is busy with the one before. */
async function put(dev, id, address, bytes = new Uint8Array(0), once = false) {
  for (let n = 0; ; n++) {
    const { status } = await dev.client.set(dev.handle, id, bytes, address);
    if (status === LinkStatus.OK) return;
    if (n > 150 || !(isRetryableStatus(status) || (status === LinkStatus.TIMEOUT && !once && n < 15))) {
      throw Object.assign(say(status === LinkStatus.DENIED ? "This browser isn't allowed to change this DSPi." : status === LinkStatus.LOCKED ? "Another app is changing this DSPi. Try again in a moment." : `The DSPi refused a step (0x${status.toString(16)}).`), { status });
    }
    await wait(50);
  }
}
/* The live block, once two readings in a row agree: a load or a write may still be landing. */
async function block(dev) {
  let last = null;
  for (let n = 0; n < 60; n++) {
    const b = await dev.read(ID.params, WIRE_BYTES);
    if (b?.length === WIRE_BYTES) {
      if (last && eq(b, last, 0, AT.lg) && eq(b, last, AT.lgEnd)) return b;
      last = b;
    }
    await wait(40);
  }
  throw say("The DSPi didn't send its settings.");
}
/* Writes a block. While DSPi applies one it answers nothing, so a missing answer is settled by reading back. */
async function putBlock(dev, b) {
  for (let n = 0; ; n++) {
    try {
      await put(dev, ID.params, 0, b, true);
      break;
    } catch (e) {
      if (e.status !== LinkStatus.TIMEOUT || n > 3) throw e;
      if (eq(await block(dev), b, 16, AT.device)) break;
    }
  }
  // Applied once the sound counts as changed. A save sent now is certain to hold it.
  for (let n = 0; n < 40; n++) {
    const f = await dev.read(ID.saveState, 16);
    if (f && f[0] & 1) return;
    await wait(40);
  }
}
/* Runs a job with the sound muted and the page not reacting to every step. */
async function quietly(dev, job) {
  await dev.sent();
  dev.busy = true;
  let was = null;
  try {
    const m = await dev.read(ID.mute, 1);
    if (!m) throw say("The DSPi doesn't answer.");
    was = m[0];
    await put(dev, ID.mute, 0, Uint8Array.of(1));
    return await job();
  } finally {
    try {
      if (was === 0) await put(dev, ID.mute, 0, Uint8Array.of(0));
    } finally {
      dev.busy = false;
      await dev.reload();
    }
  }
}
async function readControls(dev, step) {
  const all = {};
  for (const [kind, [count, id, length]] of Object.entries(CONTROLS)) {
    step("Reading the controls");
    all[kind] = [];
    for (let i = 0; i < count; i++) {
      const b = await dev.read(id, length, i);
      all[kind].push(b);
    }
  }
  const arm = await dev.read(ARM, 1);
  return { ...all, arm };
}

/**
 * Reads everything a DSPi stores.
 *
 * @param dev A LiveDevice.
 * @param step Told what is happening, for the screen.
 * @returns The backup, ready for JSON.
 */
export function makeBackup(dev, step) {
  return quietly(dev, async () => {
    step("Reading the sound");
    const live = await block(dev), dir = await dev.read(ID.directory, 5), flags = await dev.read(ID.saveState, 16);
    if (!dir || !flags) throw say("The DSPi didn't send its list of presets.");
    const active = dir[4], dirty = (flags[0] & 1) !== 0, slots = Array(SLOTS).fill(null), missed = [];
    // Muting for this backup is not part of what was set.
    let device = live[AT.recall] & OWN_WIRING ? null : live, moved = false, recalled = false;
    try {
      for (let i = 0; i < SLOTS; i++) {
        if (!(((dir[0] | (dir[1] << 8)) >> i) & 1)) continue;
        const n = await dev.read(ID.presetName, 32, i), name = (n && text(n)) || `Preset ${i + 1}`;
        step(`Reading preset ${i + 1}, ${name}`);
        let b = live;
        if (i !== active || dirty || moved) {
          try {
            moved = true;
            await dev.loadSlot(i);
          } catch (e) {
            if (e.status !== LinkStatus.VC_ERR_STATE) throw e;
            missed.push(`Preset ${i + 1} is damaged and was left out`);
            continue;
          }
          b = await block(dev);
        }
        if (b[AT.recall]) recalled = true;
        else device ??= b;
        slots[i] = { name, b: pack(b) };
      }
    } finally {
      if (moved) {
        step("Putting back what was playing");
        await dev.loadSlot(active);
        if (dirty) await putBlock(dev, quietBlock(live));
        // A preset can bring a volume or an input of its own. Wiring goes back by itself with the load.
        if (recalled) await listening(dev, live);
      }
    }
    if (moved) {
      const now = await block(dev);
      if (!eq(now, live, 16, AT.device)) missed.push("The sound playing now differs from before. Load the preset again");
    }
    step("Reading the device settings");
    const extra = [];
    for (const [id, address, length] of EXTRA) {
      const b = await dev.read(id, length, address);
      if (b) extra.push([id, address, pack(b)]);
    }
    const cs = await readControls(dev, step), text64 = (b) => b && pack(b);
    return {
      backup: {
        kind: KIND, format: FORMAT, made: new Date().toISOString(), name: dev.state.name, serial: dev.info.serial, firmware: dev.info.audio, wire: WIRE_VERSION,
        active, dirty, live: pack(live), device: pack(device ?? live), slots, extra,
        controls: Object.fromEntries(Object.entries(cs).map(([k, v]) => [k, Array.isArray(v) ? v.map(text64) : text64(v)])),
      },
      notes: missed,
    };
  });
}
/* The volume, its limit and the input, as a block has them. */
async function listening(dev, b) {
  await put(dev, ID.volume, 0, b.slice(AT.vol, AT.vol + 4));
  await put(dev, ID.limit, 0, b.slice(AT.limit, AT.limit + 4));
  await put(dev, ID.input, 0, b.slice(AT.input, AT.input + 1));
}
/* A block to write, still muted. With `device` its second part, the device settings, counts too. */
function quietBlock(b, device) {
  const c = b.slice();
  c[AT.flags] = device ? 1 : 0;
  c[AT.mute] = 1;
  // A DAC mute that is off reads as all zero, without the pin it remembers. A pin that can't exist makes DSPi leave it alone.
  if (!c[AT.dacOn]) c[AT.dacPin] = 0xfe;
  return c;
}

/**
 * Checks the text of a backup file made by makeBackup().
 *
 * @returns The backup, or null when the text is something else. Throws when it is one that cannot be used.
 */
export function readBackup(txt) {
  let o;
  try {
    o = JSON.parse(txt);
  } catch {
    return null;
  }
  if (o?.kind !== KIND) return null;
  if (o.format !== FORMAT || o.wire !== WIRE_VERSION) throw say("This backup was made for another version of DSPi, so it can't be restored here.");
  try {
    const head = unpack(o.live, WIRE_BYTES);
    const b = (t) => {
      const x = unpack(t, WIRE_BYTES);
      if (!eq(x, head, 0, 8) || x[0] !== WIRE_VERSION) throw 0;
    };
    b(o.live);
    b(o.device);
    if (o.slots.length !== SLOTS || !(o.active >= 0 && o.active < SLOTS)) throw 0;
    for (const s of o.slots) if (s) {
      if (typeof s.name !== "string") throw 0;
      b(s.b);
    }
    for (const [id, address, t] of o.extra) {
      const e = EXTRA.find((e) => e[0] === id && e[1] === address);
      if (!e) throw 0;
      unpack(t, e[2]);
    }
    for (const [k, [count, , length]] of Object.entries(CONTROLS)) {
      if (o.controls[k].length !== count) throw 0;
      for (const t of o.controls[k]) if (t !== null) unpack(t, length);
    }
    if (o.controls.arm !== null) unpack(o.controls.arm, 1);
  } catch {
    throw say("This backup file is damaged.");
  }
  return o;
}

/**
 * Puts a backup on a DSPi. Presets in slots the backup has empty stay.
 *
 * @param dev A LiveDevice.
 * @param o What readBackup() returned.
 * @param what {presets, controls, device}: which parts to put back.
 * @param step Told what is happening, for the screen.
 * @returns Sentences about what could not be put back.
 */
export function restoreBackup(dev, o, what, step) {
  return quietly(dev, async () => {
    const notes = [], before = await block(dev);
    if (!eq(before, unpack(o.live), 0, 8)) throw say("This backup is from a different kind of DSPi.");
    const dir = await dev.read(ID.directory, 5), f = await dev.read(ID.saveState, 16);
    // How loud it plays now stays, so nothing comes back louder than expected.
    const volume = before.slice(AT.vol, AT.vol + 4);
    if (what.device) {
      step("Restoring the device settings");
      const b = quietBlock(before, true);
      b.set(unpack(o.device).subarray(AT.wiring), AT.wiring);
      b[AT.recall] &= ~OWN_WIRING; // or the wiring would become the active preset's
      b[AT.mute] = 1;
      if (!b[AT.dacOn]) b[AT.dacPin] = before[AT.dacOn] ? 0xff : 0xfe; // 0xff: no pin, which switches it off
      b.set(volume, AT.vol);
      await putBlock(dev, b);
      await block(dev);
      for (const [id, address, t] of o.extra) {
        const [, , length, name] = EXTRA.find((e) => e[0] === id && e[1] === address), want = unpack(t), have = await dev.read(id, length, address);
        if (have && eq(want, have)) continue;
        try {
          await put(dev, id, address, name ? bare(want) : want);
        } catch (e) {
          if (e.status === undefined || e.status >= 0x80) throw e;
          notes.push(name ? `The name ${text(want)} was refused` : "A device setting was refused");
        }
      }
    }
    const device = await block(dev);
    if (what.presets) {
      for (let i = 0; i < SLOTS; i++) {
        const s = o.slots[i];
        if (!s) continue;
        step(`Restoring preset ${i + 1}, ${s.name}`);
        const b = unpack(s.b), own = b[AT.recall];
        if (own) {
          // What a preset recalls is saved from the live values, so then those have to be there too.
          const c = quietBlock(own & OWN_WIRING ? b : device, true);
          c.set(b.subarray(16, AT.device), 16);
          c.set(b.subarray(AT.input, AT.mute), AT.input);
          c[AT.recall] = own;
          await putBlock(dev, c);
        } else {
          for (let n = 0; n < 100 && (await dev.read(ID.recall, 1))?.[0]; n++) {
            await put(dev, ID.recall, 0, Uint8Array.of(0));
            await wait(40);
          }
          await putBlock(dev, quietBlock(b));
        }
        await dev.saveSlot(i);
        await put(dev, ID.presetName, i, new TextEncoder().encode(s.name).slice(0, 31));
      }
      step("Loading the sound");
      if (o.slots[o.active]) {
        await dev.loadSlot(o.active);
      }
      if (o.dirty || !o.slots[o.active]) {
        await putBlock(dev, quietBlock(unpack(o.live)));
      }
    } else if (what.device && dir && f && !(f[0] & 1)) {
      // The live sound went along unchanged; loading it again takes away its "not saved" mark.
      await dev.loadSlot(dir[4]);
    }
    await listening(dev, device);
    if (what.controls) notes.push(...(await restoreControls(dev, o.controls, step)));
    return notes;
  });
}

/* Only what differs is written. What uses an output on the board goes before that output and comes back after it. */
async function restoreControls(dev, saved, step) {
  step("Restoring the controls");
  const have = await readControls(dev, step), want = {}, notes = [];
  for (const k of Object.keys(CONTROLS)) want[k] = saved[k].map((t, i) => (t === null ? have[k][i] : unpack(t)));
  const differs = (k, i) => want[k][i] && have[k][i] && !eq(want[k][i], have[k][i]);
  const aux = (b) => b && AUX.includes(b[0]), slots = (k) => Array.from({ length: CONTROLS[k][0] }, (_, i) => i);
  const all = slots("part").some((i) => differs("part", i) && (aux(want.part[i]) || aux(have.part[i])));
  const todo = (k) => slots(k).filter((i) => want[k][i] && have[k][i] && (all || differs(k, i)));
  const send = async (k, i, b, what) => {
    const [, id, , tag] = CONTROLS[k];
    try {
      if (k === "macro") {
        for (let s = 0; s < b[32] && s < 8; s++) await dev.editOne(MACRO_STEP, (s << 8) | i, b.slice(36 + 12 * s, 48 + 12 * s), tag | i);
        await dev.editOne(MACRO_HEAD, i, b.slice(0, 36), tag | i);
      } else await dev.editOne(id, i, k === "name" ? bare(b) : b, tag | i);
    } catch (e) {
      if (!e.plain) throw e;
      if (what) notes.push(`${what}: ${e.message}`);
    }
  };
  const clear = async (k, list) => {
    for (const i of list) if (!none(have[k][i])) await send(k, i, new Uint8Array(CONTROLS[k][2]));
  };
  dev.editing = true;
  try {
    const parts = todo("part"), macros = todo("macro"), irs = todo("ir"), triggers = todo("trigger");
    await clear("trigger", triggers);
    await clear("ir", irs);
    await clear("part", parts.filter((i) => !aux(have.part[i])));
    await clear("macro", macros);
    await clear("part", parts.filter((i) => aux(have.part[i])));
    const early = (i) => aux(want.part[i]) || want.part[i][0] === 8, called = (i) => text(want.name[i] ?? new Uint8Array(1)) || `Control ${i + 1}`;
    const parts2 = parts.filter((i) => !none(want.part[i]));
    for (const i of parts2.filter(early)) await send("part", i, want.part[i], called(i));
    if (parts2.some((i) => want.part[i][0] === 8) || slots("part").some((i) => have.part[i]?.[0] === 8)) {
      for (const i of todo("page")) await send("page", i, want.page[i], `Display page ${i + 1}`);
      if (differs("display", 0)) await send("display", 0, want.display[0], "Display");
    }
    for (const i of macros) if (!none(want.macro[i])) await send("macro", i, want.macro[i], `Macro ${text(want.macro[i])}`);
    for (const i of parts2.filter((i) => !early(i))) await send("part", i, want.part[i], called(i));
    for (const i of slots("name")) if (differs("name", i) || (all && want.name[i])) await send("name", i, want.name[i]);
    for (const i of irs) if (!none(want.ir[i])) await send("ir", i, want.ir[i], `Remote button ${i + 1}`);
    for (const i of triggers) if (!none(want.trigger[i])) await send("trigger", i, want.trigger[i], `Automation ${i + 1}`);
    const arm = saved.arm && unpack(saved.arm);
    if (arm && have.arm && arm[0] !== have.arm[0]) await put(dev, ARM, 0, arm);
  } finally {
    dev.editing = false;
    if (dev.catalog) await dev.loadControls().catch(() => {});
  }
  return notes;
}
