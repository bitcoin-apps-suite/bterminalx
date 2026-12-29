/** One chosen folder for each id. Every operation is checked again from the disk: nothing the page says is a path until it has been. */
const fs = require('node:fs/promises'), { constants: C } = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto');
const BIG = 2_000_000, MOST = 5000;
const no = (words) => Object.assign(new Error(words), { ours: true });

function folders() {
  const open = new Map(); // id -> real path; one of these for each window, gone with it
  const inside = (root, p) => p === root || p.startsWith(root === '/' ? '/' : root + '/');
  function parts(rel) {
    if (typeof rel !== 'string' || rel.length > 4096 || rel.includes('\0') || path.isAbsolute(rel)) throw no('That isn’t in this folder.');
    const l = rel.split('/').filter((x) => x && x !== '.');
    if (l.includes('..')) throw no('That isn’t in this folder.');
    return l;
  }
  const root = (id) => { const r = typeof id === 'string' && open.get(id); if (!r) throw no('That folder isn’t open any more. Open it again.'); return r; };
  async function real(id, rel) {
    const r = root(id), p = await fs.realpath(path.join(r, ...parts(rel))).catch(() => { throw no('That isn’t there any more.'); });
    if (!inside(r, p)) throw no('That leads outside this folder.');
    return p;
  }
  return {
    async add(chosen, keep = false) { const p = await fs.realpath(chosen), id = randomUUID(); if (!(await fs.stat(p)).isDirectory()) throw no('That isn’t a folder.'); if (!keep) open.clear(); open.set(id, p); return { id, name: path.basename(p) || p }; },
    where: (id) => root(id),
    clear: () => open.clear(),
    async list(id, rel) {
      const r = root(id), p = await real(id, rel), out = [], dir = await fs.opendir(p).catch(() => { throw no('This folder can’t be read.'); });
      for await (const x of dir) { // closes the folder itself
        let kind = x.isDirectory() ? 'directory' : x.isFile() ? 'file' : null;
        if (x.isSymbolicLink()) { const to = await fs.realpath(path.join(p, x.name)).catch(() => null), s = to && inside(r, to) && await fs.stat(to).catch(() => null); kind = !s ? null : s.isDirectory() ? 'directory' : s.isFile() ? 'file' : null; }
        if (kind) out.push({ name: x.name, kind });
        if (out.length >= MOST) break;
      }
      return out;
    },
    async read(id, rel) {
      // Not blocking, so a pipe can't hang us; and no link in the last step, which realpath has already followed.
      const f = await fs.open(await real(id, rel), C.O_RDONLY | C.O_NOFOLLOW | C.O_NONBLOCK).catch((e) => { throw e.ours ? e : no('This file can’t be read.'); });
      try {
        const s = await f.stat();
        if (!s.isFile()) throw no('That isn’t an ordinary file.');
        if (s.size > BIG) return { size: s.size, at: s.mtimeMs, bytes: null };
        const b = Buffer.alloc(BIG + 1); let n = 0;
        for (;;) { const { bytesRead } = await f.read(b, n, b.length - n, n); if (!bytesRead) break; n += bytesRead; if (n > BIG) return { size: n, at: s.mtimeMs, bytes: null }; }
        return { size: n, at: s.mtimeMs, bytes: new Uint8Array(b.subarray(0, n)) };
      } finally { await f.close(); }
    },
    async write(id, rel, text) {
      if (typeof text !== 'string' || text.length > 8_000_000) throw no('That’s too big to save here.');
      const l = parts(rel), name = l.pop();
      if (!name) throw no('That isn’t a file.');
      const dir = await real(id, l.join('/')), target = path.join(dir, name), was = await fs.lstat(target).catch((e) => { if (e.code === 'ENOENT') return null; throw no('This file can’t be written.'); });
      if (was?.isSymbolicLink()) throw no('That file is a link to another one. Open the real file to change it.');
      if (was && !was.isFile()) throw no('That isn’t an ordinary file.');
      if (was && !(was.mode & 0o200)) throw no('This file is read-only, so it isn’t saved.'); // a rename would get past it
      const beside = path.join(dir, `.bterminalx-${randomUUID()}.tmp`);
      try {
        const f = await fs.open(beside, 'wx', 0o600);
        try { await f.writeFile(text); await f.chmod(was ? was.mode & 0o777 : 0o644); await f.sync(); } finally { await f.close(); }
        await fs.rename(beside, target);
      } catch { await fs.rm(beside, { force: true }).catch(() => {}); throw no('The file couldn’t be written, so it isn’t saved.'); }
    },
  };
}
module.exports = { folders };
