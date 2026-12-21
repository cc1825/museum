"""z-fighting 전수 스캔 — 장면의 모든 메시 삼각형을 월드 좌표 평면으로 묶어 같은 평면·같은 방향으로 겹치는 면을 찾는다.
실행: BASE=http://127.0.0.1:8792/index.html python3 _tests/_scan_zfight.py
"""
import asyncio, os, json, functools, http.server, socket, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LP = ":".join([
    "/workspace/work/_pwlibs/libs/usr/lib/x86_64-linux-gnu",
    "/workspace/work/_pwlibs/libs/lib/x86_64-linux-gnu",
    "/workspace/.libs/deps/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/deps/lib/x86_64-linux-gnu",
    "/workspace/.libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/root/lib/x86_64-linux-gnu",
    "/workspace/.cache/chromedeps/usr/lib/x86_64-linux-gnu",
    "/workspace/.cache/chromedeps/lib",
    "/workspace/.libs/nss/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/nspr/lib",
])
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
BASE = os.environ.get("BASE", "http://127.0.0.1:8792/index.html")


def start_server():
    port = 8792
    try:
        s = socket.create_connection(("127.0.0.1", port), timeout=0.4); s.close()
        return None
    except OSError:
        pass
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    class Quiet(http.server.ThreadingHTTPServer):
        def handle_error(self, *a):
            pass
    httpd = Quiet(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


SCAN_JS = r"""(async () => {
  const scene = __museum.camera.parent;
  scene.updateMatrixWorld(true);
  const skipNames = new Set(['sky']);

  function collectTris(obj, out, topName, skipTags) {
    if (!obj.visible) return;
    let top = topName;
    if (obj.parent === scene) top = obj.name || '(unnamed)';
    if (obj.userData && (obj.userData.kind === 'artwork' || obj.userData.kind)) {
      // 액자·벤치등 상호작용 메시도 포함하되 표시
    }
    if (obj.isMesh && obj.geometry && obj.geometry.attributes.position && !skipNames.has(obj.name)) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat && mat.visible !== false) {
        const geo = obj.geometry;
        // local descriptor relative to top group
        const topObj = (() => { let p = obj; while (p && p.parent !== scene) p = p.parent; return p; })();
        let lcx = 0, lcy = 0, lcz = 0, lsx = 0, lsy = 0, lsz = 0;
        if (topObj && geo.boundingBox === null) geo.computeBoundingBox();
        if (topObj && geo.boundingBox) {
          const bb = geo.boundingBox;
          const inv = topObj.matrixWorld.clone().invert().elements;
          const cen = [(bb.min.x+bb.max.x)/2, (bb.min.y+bb.max.y)/2, (bb.min.z+bb.max.z)/2];
          const m = obj.matrixWorld.elements;
          const wx = m[0]*cen[0]+m[4]*cen[1]+m[8]*cen[2]+m[12];
          const wy = m[1]*cen[0]+m[5]*cen[1]+m[9]*cen[2]+m[13];
          const wz = m[2]*cen[0]+m[6]*cen[1]+m[10]*cen[2]+m[14];
          lcx = inv[0]*wx+inv[4]*wy+inv[8]*wz+inv[12];
          lcy = inv[1]*wx+inv[5]*wy+inv[9]*wz+inv[13];
          lcz = inv[2]*wx+inv[6]*wy+inv[10]*wz+inv[14];
          let mnx=1e9,mny=1e9,mnz=1e9,mxx=-1e9,mxy=-1e9,mxz=-1e9;
          for (const cx of [bb.min.x,bb.max.x]) for (const cy of [bb.min.y,bb.max.y]) for (const cz of [bb.min.z,bb.max.z]) {
            const px = m[0]*cx+m[4]*cy+m[8]*cz+m[12], py = m[1]*cx+m[5]*cy+m[9]*cz+m[13], pz = m[2]*cx+m[6]*cy+m[10]*cz+m[14];
            const lx = inv[0]*px+inv[4]*py+inv[8]*pz+inv[12];
            const ly = inv[1]*px+inv[5]*py+inv[9]*pz+inv[13];
            const lz = inv[2]*px+inv[6]*py+inv[10]*pz+inv[14];
            mnx=Math.min(mnx,lx); mxx=Math.max(mxx,lx); mny=Math.min(mny,ly); mxy=Math.max(mxy,ly); mnz=Math.min(mnz,lz); mxz=Math.max(mxz,lz);
          }
          lsx = mxx-mnx; lsy = mxy-mny; lsz = mxz-mnz;
        }
        const desc = `${top}/${geo.type.replace('Geometry','')}:${mat.color ? mat.color.getHexString() : ''}@(${lcx.toFixed(2)},${lcy.toFixed(2)},${lcz.toFixed(2)}) sz(${lsx.toFixed(2)},${lsy.toFixed(2)},${lsz.toFixed(2)})${mat.transparent && mat.depthWrite === false ? ' T' : ''}`;
        const pos = geo.attributes.position;
        const idx = geo.index;
        const me = obj.matrixWorld.elements;
        const vx = new Float64Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          vx[i*3] = me[0]*x + me[4]*y + me[8]*z + me[12];
          vx[i*3+1] = me[1]*x + me[5]*y + me[9]*z + me[13];
          vx[i*3+2] = me[2]*x + me[6]*y + me[10]*z + me[14];
        }
        const triCount = idx ? idx.count / 3 : pos.count / 3;
        const transparent = !!mat.transparent && mat.depthWrite === false;
        const side = mat.side == null ? 0 : mat.side; // 0 Front, 1 Back, 2 Double
        // obj name path
        let path = [];
        let p = obj;
        while (p && p !== scene) { path.push(p.name || p.type); p = p.parent; }
        path = path.reverse().join('/');
        const baseColor = mat.color ? mat.color.getHexString() : '';
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t*3) : t*3, i1 = idx ? idx.getX(t*3+1) : t*3+1, i2 = idx ? idx.getX(t*3+2) : t*3+2;
          const ax = vx[i0*3], ay = vx[i0*3+1], az = vx[i0*3+2];
          const bx = vx[i1*3], by = vx[i1*3+1], bz = vx[i1*3+2];
          const cx = vx[i2*3], cy = vx[i2*3+1], cz = vx[i2*3+2];
          const ux = bx-ax, uy = by-ay, uz = bz-az;
          const wx = cx-ax, wy = cy-ay, wz = cz-az;
          let nx = uy*wz - uz*wy, ny = uz*wx - ux*wz, nz = ux*wy - uy*wx;
          const nl = Math.hypot(nx, ny, nz);
          if (nl < 1e-9) continue;
          nx /= nl; ny /= nl; nz /= nl;
          const d = nx*ax + ny*ay + nz*az;
          out.push({
            top, path, desc, geo: geo.type, matType: mat.type, color: baseColor,
            transparent, side,
            nx, ny, nz, d,
            ax, ay, az, bx, by, bz, cx, cy, cz, area: nl / 2,
            depthWrite: mat.depthWrite !== false
          });
        }
      }
    }
    for (const ch of obj.children) collectTris(ch, out, top, skipTags);
  }

  const tris = [];
  const allowed = new Set((window.__scanAllowed || ['rotunda', 'slot-sapphire', 'slot-ruby', 'slot-emerald', 'slot-amethyst', 'slot-topaz']));
  for (const ch of scene.children) {
    if (!allowed.has(ch.name)) continue;
    collectTris(ch, tris, ch.name || '(unnamed)', null);
  }

  // Bucket by normal direction only; within each bucket sort by plane distance
  const buckets = new Map();
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const nk = Math.round(t.nx*40) + ',' + Math.round(t.ny*40) + ',' + Math.round(t.nz*40);
    if (!buckets.has(nk)) buckets.set(nk, []);
    buckets.get(nk).push(i);
  }
  for (const arr of buckets.values()) arr.sort((a, b) => tris[a].d - tris[b].d);

  function proj2(t) {
    // orthonormal basis u,v perpendicular to normal
    let ux, uy, uz;
    if (Math.abs(t.nx) < 0.9) { ux = 0; uy = -t.nz; uz = t.ny; }
    else { ux = -t.nz; uy = 0; uz = t.nx; }
    const ul = Math.hypot(ux, uy, uz); ux/=ul; uy/=ul; uz/=ul;
    const vx = t.ny*uz - t.nz*uy, vy = t.nz*ux - t.nx*uz, vz = t.nx*uy - t.ny*ux;
    const out = [];
    for (const [x,y,z] of [[t.ax,t.ay,t.az],[t.bx,t.by,t.bz],[t.cx,t.cy,t.cz]]) {
      out.push([x*ux + y*uy + z*uz, x*vx + y*vy + z*vz]);
    }
    return out;
  }
  function clipPoly(subject, clip) {
    // clip convex polygon (CCW)
    let out = subject;
    for (let i = 0; i < clip.length && out.length; i++) {
      const a = clip[i], b = clip[(i+1)%clip.length];
      const ex = b[0]-a[0], ey = b[1]-a[1];
      const inside = (p) => ex*(p[1]-a[1]) - ey*(p[0]-a[0]) >= -1e-9;
      const inp = out; out = [];
      for (let j = 0; j < inp.length; j++) {
        const p = inp[j], q = inp[(j+1)%inp.length];
        const pin = inside(p), qin = inside(q);
        if (pin) out.push(p);
        if (pin !== qin) {
          const x1 = p[0], y1 = p[1], x2 = q[0], y2 = q[1];
          const dx = x2-x1, dy = y2-y1;
          const den = ex*dy - ey*dx;
          if (Math.abs(den) > 1e-12) {
            const s = (ex*(a[1]-y1) - ey*(a[0]-x1)) / den;
            // solve properly: p + s*(q-p) on line a + t*(b-a)
            const tt = ((x1-a[0])*ey - (y1-a[1])*ex) / (dx*ey - dy*ex);
            out.push([x1 + tt*dx, y1 + tt*dy]);
          }
        }
      }
    }
    return out;
  }
  function polyArea(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i+1)%p.length]; a += p[i][0]*q[1] - q[0]*p[i][1]; }
    return Math.abs(a)/2;
  }
  function ensureCCW(p) { if (polyArea(p) < 0) return p.slice().reverse(); return p; }
  function overlapArea(A, B) {
    const a = ensureCCW(A), b = ensureCCW(B);
    // quick bbox
    const ba = [Math.min(...a.map(p=>p[0])), Math.max(...a.map(p=>p[0])), Math.min(...a.map(p=>p[1])), Math.max(...a.map(p=>p[1]))];
    const bb = [Math.min(...b.map(p=>p[0])), Math.max(...b.map(p=>p[0])), Math.min(...b.map(p=>p[1])), Math.max(...b.map(p=>p[1]))];
    if (ba[1] < bb[0] - 1e-9 || bb[1] < ba[0] - 1e-9 || ba[3] < bb[2] - 1e-9 || bb[3] < ba[2] - 1e-9) return 0;
    // clip subject A by B's half-planes using CCW B
    let out = a;
    for (let i = 0; i < b.length && out.length; i++) {
      const p0 = b[i], p1 = b[(i+1)%b.length];
      const ex = p1[0]-p0[0], ey = p1[1]-p0[1];
      const inside = (p) => ex*(p[1]-p0[1]) - ey*(p[0]-p0[0]) >= -1e-10;
      const inp = out; out = [];
      for (let j = 0; j < inp.length; j++) {
        const p = inp[j], q = inp[(j+1)%inp.length];
        const pin = inside(p), qin = inside(q);
        if (pin) out.push(p);
        if (pin !== qin) {
          const dx = q[0]-p[0], dy = q[1]-p[1];
          const den = dx*ey - dy*ex;
          if (Math.abs(den) > 1e-12) {
            const tt = ((p0[0]-p[0])*ey - (p0[1]-p[1])*ex) / den;
            out.push([p[0] + tt*dx, p[1] + tt*dy]);
          }
        }
      }
    }
    return out.length >= 3 ? polyArea(out) : 0;
  }

  const findings = [];
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    for (let ii = 0; ii < list.length; ii++) {
      const i = list[ii];
      const A = tris[i];
      for (let jj = ii+1; jj < list.length; jj++) {
        const j = list[jj];
        if (i === j) continue;
        const B = tris[j];
        if (Math.abs(B.d - A.d) > 0.0035) break; // sorted by d
        const dot = A.nx*B.nx + A.ny*B.ny + A.nz*B.nz;
        if (Math.abs(dot) < 0.9995) continue;
        // plane distance: A normal · (B point) - A.d
        const pd = Math.abs(A.nx*B.ax + A.ny*B.ay + A.nz*B.az - A.d);
        if (pd > 0.003) continue;
        const sameDir = dot > 0;
        const ar = overlapArea(proj2(A), proj2(B));
        if (ar < 0.0008) continue;
        if (!sameDir) {
          // opposite facing only visible if both DoubleSide
          if (!(A.side === 2 && B.side === 2)) continue;
        }
        // facing visibility: FrontSide means visible only when viewed from normal side
        if (A.side === 1) continue; // BackSide geometry normal is back; handle skip
        if (B.side === 1) continue;
        findings.push({
          area: +ar.toFixed(4), sameDir, pd: +pd.toFixed(4),
          A: { top: A.top, path: A.path, desc: A.desc, geo: A.geo, color: A.color, transparent: A.transparent, side: A.side, depthWrite: A.depthWrite,
               n: [A.nx,A.ny,A.nz].map(v=>+v.toFixed(3)), d: +A.d.toFixed(3),
               c: [(A.ax+A.bx+A.cx)/3, (A.ay+A.by+A.cy)/3, (A.az+A.bz+A.cz)/3].map(v=>+v.toFixed(2)) },
          B: { top: B.top, path: B.path, desc: B.desc, geo: B.geo, color: B.color, transparent: B.transparent, side: B.side, depthWrite: B.depthWrite,
               n: [B.nx,B.ny,B.nz].map(v=>+v.toFixed(3)), d: +B.d.toFixed(3),
               c: [(B.ax+B.bx+B.cx)/3, (B.ay+B.by+B.cy)/3, (B.az+B.bz+B.cz)/3].map(v=>+v.toFixed(2)) }
        });
      }
    }
  }
  // merge findings into groups by (A.path,B.path,plane)
  const groups = new Map();
  for (const f of findings) {
    const key = [f.A.desc, f.B.desc, f.sameDir, Math.round(f.A.d*50)/50, f.A.n.join(',')].join(' | ');
    if (!groups.has(key)) groups.set(key, { key, count: 0, area: 0, sample: f, maxArea: 0 });
    const g = groups.get(key);
    g.count++; g.area += f.area; g.maxArea = Math.max(g.maxArea, f.area);
  }
  const grouped = Array.from(groups.values()).sort((a,b) => b.area - a.area);
  return { meshCount: null, triCount: tris.length, findingCount: findings.length,
           groupCount: grouped.length,
           groups: grouped.map(g => ({ count: g.count, area: +g.area.toFixed(4), maxArea: g.maxArea, sample: g.sample })), findings };
})()"""


async def main():
    httpd = start_server()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
        c = await b.new_context(viewport={"width": 390, "height": 844})
        pg = await c.new_page()
        # block remote art images to boot fast
        async def route_img(route):
            url = route.request.url
            if url.startswith("http://127.0.0.1:8792"):
                await route.continue_()
            else:
                await route.abort()
        await pg.route("**/*", route_img)
        await pg.goto(BASE, wait_until="domcontentloaded")
        await pg.wait_for_function("() => !!window.__museum", timeout=120000)
        await pg.wait_for_timeout(800)
        allowed = os.environ.get("ALLOWED")
        if allowed:
            await pg.evaluate("(a) => { window.__scanAllowed = a; }", allowed.split(","))
        res = await pg.evaluate(SCAN_JS)
        print("tris", res["triCount"], "findings", res["findingCount"], "groups", res["groupCount"], flush=True)
        for g in res["groups"]:
            s = g["sample"]
            A, B = s["A"], s["B"]
            print(f"[{g['count']:3d} tris | area {g['area']:.2f} m² | max {g['maxArea']:.3f}] sameDir={s['sameDir']} pd={s['pd']} n={A['n']} d={A['d']} c={A['c']}")
            print(f"    A: {A['desc']} side={A['side']}")
            print(f"    B: {B['desc']} side={B['side']}")
        with open(os.path.join(ROOT, "_tests", "_scan_zfight_out.json"), "w") as f:
            json.dump(res, f, ensure_ascii=False, indent=1)
        await b.close()


asyncio.run(main())
