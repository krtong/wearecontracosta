import UIKit
import Metal
import simd

/// Puts the board's state on the map: which lines and areas are drawn, where the pins and names stand, which old map lies under them,
/// and what a tap on the map opens. The order and the colors are the website's.
@MainActor final class Overlay {
    private let board: Board, names: Names; private weak var renderer: Renderer?
    private var lines: Lines?, relief: Relief?, paths: [String: Lines.Path?] = [:], areas: [String: Lines.Area?] = [:], townMaps: [String: [TownMap]] = [:], asked = false, bridges: [String: Lines.Path?] = [:]
    private enum When { case always, near, above } // near: closer than 7 km to the ground; above: looking down, fading out by 30 degrees
    private var marks: [(mark: Lines.Mark, when: When)] = [], touchable: [(story: Story, ring: [SIMD2<Float>], line: Bool)] = []
    private var ground = "", tab = Board.Tab.news, shown: Float = 1, steep: Float = 0, near = false, waiting = false

    init(_ b: Board, _ r: Renderer, _ n: Names) {
        board = b; renderer = r; names = n
        r.overlay = { [weak self] e, _ in self?.draw(e) }; r.onMove = { [weak self] c in self?.moved(c) }
        r.onFade = { [weak self] f in guard let self else { return }; self.shown = f; self.names.alpha = CGFloat(f); if self.board.rewinding != (f == 0) { self.board.rewinding = f == 0 } }
        n.onPin = { [weak b] in b?.select($0) }; b.changed = { [weak self] in self?.changed() }
    }
    /// Several changes in one go are drawn once.
    func changed() { guard !waiting else { return }; waiting = true; DispatchQueue.main.async { [weak self] in self?.waiting = false; self?.refresh() } }

    private func moved(_ c: Camera) {
        names.place(c); let e = c.view.eye; steep = max(0, 1 - c.view.tilt * 180 / .pi / 30); near = e.y - (c.county.ground(e.x, e.z) ?? 0) < 7000
        lines?.half = c.size / 2; lines?.scale = c.size.y / 2 / (c.tanY * c.view.far)
    }
    private func draw(_ e: MTLRenderCommandEncoder) {
        guard let l = lines, shown > 0 else { return }
        for m in marks { switch m.when { case .always: l.draw(m.mark, e, alpha: shown); case .near: if near { l.draw(m.mark, e, alpha: shown) }; case .above: if steep > 0 { l.draw(m.mark, e, alpha: steep * shown) } } }
    }

    // MARK: a tap on the map
    func tap(_ p: CGPoint) {
        board.touchedMap(); if shown == 0 { return }; guard let c = renderer?.camera, let hit = area(at: p, c, open: board.open) else { if board.open != nil { board.close() }; return }
        if board.open == nil, let s = hit { board.select(s) }
    }
    /// The story whose area is there; with one open, only its own counts. nil: nothing there.
    private func area(at p: CGPoint, _ c: Camera, open: Story?) -> Story?? {
        func seen(_ r: [SIMD2<Float>]) -> [CGPoint] { r.compactMap { q in c.screenPoint(SIMD3(q.x, relief?.at(q.x, q.y) ?? 0, q.y)).map { CGPoint(x: CGFloat($0.x), y: CGFloat($0.y)) } } }
        let all = open.map { o in o.shapes.flatMap { s in s.rings.map { r in (story: o, ring: r.map { SIMD2($0[0], $0[1]) }, line: ["road", "hwy", "water"].contains(s.kind)) } } } ?? touchable
        for a in all where a.line { let q = seen(a.ring); for i in 1..<max(1, q.count) { let d = CGPoint(x: q[i].x - q[i - 1].x, y: q[i].y - q[i - 1].y), t = max(0, min(1, ((p.x - q[i - 1].x) * d.x + (p.y - q[i - 1].y) * d.y) / max(d.x * d.x + d.y * d.y, 1e-6)))
            if hypot(q[i - 1].x + t * d.x - p.x, q[i - 1].y + t * d.y - p.y) < 16 { return .some(a.story) } } }
        for a in all.reversed() where !a.line { let q = seen(a.ring); guard q.count > 2 else { continue }; var inside = false, j = q.count - 1
            for i in q.indices { if (q[i].y > p.y) != (q[j].y > p.y), p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x { inside.toggle() }; j = i }
            if inside { return .some(a.story) } }
        return nil
    }

    // MARK: what is drawn
    private func path(_ k: String, close: Bool = false, _ p: @autoclosure () -> [[SIMD2<Float>]]) -> Lines.Path? { if let q = paths[k] { return q }; let q = lines?.path(p(), close: close); paths[k] = .some(q); return q }
    private func fill(_ k: String, _ p: @autoclosure () -> [[SIMD2<Float>]]) -> Lines.Area? { if let q = areas[k] { return q }; let q = lines?.area(p()); areas[k] = .some(q); return q }
    private static let thin: Float = 0.4 // points on screen for each of the website's units
    /// A line with a dark one under it, so it shows on light and dark ground alike. Widths are the website's.
    private func stroke(_ p: Lines.Path?, _ c: UInt32, _ a: Float = 1, _ w: Float, dash: SIMD2<Float>? = nil, dark: (alpha: Float, width: Float)? = nil, when: When = .always) {
        guard let p else { return }; if let d = dark { marks.append((.line(p, 0, d.alpha, width: d.width * Overlay.thin, dash: dash, behind: false), when)) }
        marks.append((.line(p, c, a, width: w * Overlay.thin, dash: dash, behind: false), when))
    }

    private func refresh() {
        guard let r = renderer, let c = r.camera, let s = board.stories else { return }
        if lines == nil { do { let l = try Lines(r.device, c.county); lines = l; relief = try Relief(c.county) } catch { print("lines: \(error)"); return } }
        r.readyRewind(s.towns); showGround(r); marks = []; touchable = []; var labels: [Names.Name] = []
        func at(_ p: SIMD2<Float>, _ up: Float = 20) -> SIMD3<Float> { SIMD3(p.x, (relief?.at(p.x, p.y) ?? 0) + up, p.y) }
        let history = board.tab == .history, y = history ? board.year : Dates.year(Date())

        towns(s, y, at, &labels)
        if history { if y >= 1769 { regions(s, y, at, &labels) }
            if board.tribesShown && board.on(.towns) { let tint: [String: UInt32] = ["miwok": 0xf3d98a, "ohlone": 0x9fd6ff, "karkin": 0xb8f0c0, "yokuts": 0xf5b3a0]
                for t in s.tribes { labels.append(Names.Name(text: t.name, style: t.language ? .init(size: 12, color: tint[t.group] ?? 0xf3ead6, alpha: 0.75, spacing: 4) : .init(size: 11, italic: true, color: tint[t.group] ?? 0xf3ead6), at: [at(t.at, 30)], rank: 2, beside: false)) } }
        } else { ways(s) }
        shapes(s, at, &labels)

        let pins = board.pinned.map { p in (story: p, color: board.color(p), strength: p === board.open ? 1 : board.strength(p), open: p === board.open, hidden: p === board.open && p.shapes.contains { $0.kind == "site" || $0.kind == "venue" }, spot: at(p.xz!, 30)) }
        names.show(pins: pins, names: labels); moved(c); r.touch()
    }
    /// The map under it all: today's photo, or the ground of the year on the bar.
    private func showGround(_ r: Renderer) {
        let k = HistoryGround.key(board), was = tab; tab = board.tab; if tab == .news, was == .history { ground = k; r.leaveHistory(); return }
        guard k != ground else { return }
        if k == "" { ground = k; r.show(nil) } else if let g = HistoryGround(board) { ground = k; if was == .news { r.enter(g) } else { r.show(g) } }
    }

    private func towns(_ s: Stories, _ y: Double, _ at: (SIMD2<Float>, Float) -> SIMD3<Float>, _ labels: inout [Names.Name]) {
        guard board.on(.towns) else { return }
        for t in s.towns {
            guard let i = t.version(y) else { if let since = t.since, since <= y, t.end.map({ y < $0 }) ?? true, let p = t.p { labels.append(Names.Name(text: t.n, style: .init(alpha: 0.85), at: [at(SIMD2(p[0], p[1]), 6)], rank: 0, dotted: true)) }; continue } // a city whose limits are not mapped yet: its name only
            let v = t.v[i], lines = v.l.map { $0.map(pairs) } ?? v.r.map { $0.flatMap { $0.map(pairs) } } ?? [], p = path("town-\(t.n)-\(i)", close: v.l == nil, lines)
            stroke(p, t.city ? 0xffecbe : 0xffffff, t.city ? 0.9 : 0.55, t.city ? 1.4 : 0.9, dash: t.city ? nil : SIMD2(4, 4), dark: (0.4, t.city ? 3.2 : 2.2), when: .above)
            labels.append(Names.Name(text: t.n, style: t.city ? .init() : .init(size: 9.5, bold: false, italic: true, color: 0xffffff, alpha: 0.8), at: [at(SIMD2(t.c[0], t.c[1]), 6)], rank: t.city ? 0 : 1))
        }
    }
    private func pairs(_ f: [Float]) -> [SIMD2<Float>] { stride(from: 0, to: f.count - 1, by: 2).map { SIMD2(f[$0], f[$0 + 1]) } }

    /// Freeways, creeks and routes: the open story's own, over a darker map, and whatever Layers has switched on.
    private func ways(_ s: Stories) {
        let own = board.open?.overlays ?? []; if !own.isEmpty { marks.append((.veil(0x080a0e, 0.45), .always)) }
        func rail(_ t: Int) -> Bool { [0, 1, 2, 12].contains(t) }
        if own.contains("shore") || board.on(.creeks) { stroke(path("shore", s.shore), 0xa0d7ff, 0.75, 1.4) }
        if own.contains("creeks") || board.on(.creeks) { for canal in [false, true] { for named in [false, true] { stroke(path("creeks\(canal)\(named)", s.creeks.filter { $0.canal == canal && $0.named == named }.flatMap(\.parts)), 0x5ec8ff, 0.85, named ? 1.8 : 1.1, dash: canal ? SIMD2(5, 4) : nil) } } }
        if own.contains("freeways") || board.on(.freeways) { stroke(path("roads", s.roads.flatMap(\.parts)), 0xd2d7de, 0.55, 2.2) }
        if own.contains("out") { for r in [false, true] { for (i, f) in s.away.enumerated() where rail(f.type) == r { let k = "away-\(i)"; if paths[k] == nil { paths[k] = .some(lines?.path3(f.parts)) }
            stroke(paths[k]!, f.color, r ? 1 : 0.69, r ? 3.6 : f.type == 4 ? 2 : 1.3, dash: f.type == 4 ? SIMD2(6, 5) : nil, dark: r ? (0.7, 6) : nil) } } }
        let trains: Set<String> = ["bart", "capcorridor", "sanjoaquins", "amtrak"]
        let shown = s.routes.enumerated().filter { let k = trains.contains($1.agency) ? "rail" : $1.agency == "sfbayferry" ? "ferry" : "bus"; return own.contains(k) || k != "ferry" && board.on(.rail) }
        for r in [false, true] { for (i, w) in shown where rail(w.type) == r { stroke(path("route-\(i)", w.parts), w.color, r ? 1 : 0.8, r ? 4 : w.type == 4 ? 2 : 1.6, dash: w.type == 4 ? SIMD2(6, 5) : nil, dark: r ? (0.7, 6.5) : nil) } }
    }

    /// Land grants, and what the old printed maps show: built-up areas, blocks, tracts and owners.
    private func regions(_ s: Stories, _ y: Double, _ at: (SIMD2<Float>, Float) -> SIMD3<Float>, _ labels: inout [Names.Name]) {
        let open = board.open
        if board.on(.oldmaps), y >= 1895, y < 1947 { for (g, all) in s.sheets.sorted(by: { $0.key < $1.key }) { guard let q = all.last(where: { y >= $0.year }) else { continue }
            for (until, l) in Dictionary(grouping: q.lines, by: \.until) where y < until { stroke(path("sheet-\(g)-\(q.year)-\(until)", l.map(\.line)), 0xf0e1be, 0.75, 0.9, dash: SIMD2(2.4, 1.8), dark: (0.3, 2.4), when: .near) }
            for t in q.towns { let r = t.shapes[0].rings.map { $0.map { SIMD2($0[0], $0[1]) } }, on = t === open; if let a = fill(t.id, r) { marks.append((.area(a, 0xffecc8, on ? 0.35 : 0.18), .always)) }; stroke(path(t.id, close: true, r), 0xffecc8, 0.85, on ? 2 : 1.1); touchable += r.map { (t, $0, false) } } } }
        if board.on(.oldmaps), y >= 1868, y < 1947 { printed(y, open) }
        guard board.on(.ranchos) else { return }
        for r in s.ranchos { let k = "rancho-" + r.name, on = r.story === open
            if y < r.granted { if y >= Board.firstGrant { stroke(path(k, close: true, r.rings), 0xe8bc78, 0.42, 0.9) }; continue } // not granted yet: a thin outline
            let former = r.firstSurvey.map { y < 1947 && (y >= $0 || y >= r.patented + 1) } ?? false, a: Float = former ? 0.55 : y < r.patented + 1 ? 1 : 0; if a == 0 { continue }
            if y < Board.firstMap || on { stroke(path(k, close: true, r.rings), on ? 0xffd696 : 0xe8bc78, (on ? 1 : 0.8) * a, on ? 2.4 : 1.3, dash: former ? SIMD2(3.6, 3) : nil, dark: (0.35 * a, 3.5)) } // from 1899 the printed map shows the lines itself
            touchable += r.rings.map { (r.story, $0, false) }
            labels.append(Names.Name(text: r.name, style: .init(size: 10.5, bold: false, color: 0xecc98f, alpha: CGFloat(a)), at: [at(r.at, 20)], rank: 3)) }
    }
    private func printed(_ y: Double, _ open: Story?) {
        if !asked { asked = true; Task { let m = (try? await Task.detached(priority: .userInitiated) { try Stories.townMaps() }.value) ?? [:]; townMaps = m; changed() } }
        let looks: [String: (UInt32, Float, Float, SIMD2<Float>?)] = ["limit": (0xffffff, 0.95, 1.6, SIMD2(6, 3)), "area": (0xffecc8, 0.8, 1, nil), "block": (0xf0e1be, 0.7, 0.7, nil), "bldg": (0xfff0d7, 0.55, 0, nil), "tract": (0xe8bc78, 0.9, 1.3, nil), "own": (0xe8bc78, 0.85, 1.1, nil)]
        for (g, all) in townMaps.sorted(by: { $0.key < $1.key }) { guard let m = all.last(where: { y >= $0.year }) else { continue }
            let live = m.pieces.filter { p in p.until.map { y < $0 } ?? true }
            for (kind, ps) in Dictionary(grouping: live, by: \.kind).sorted(by: { $0.key < $1.key }) { let k = "print-\(g)-\(m.year)-\(kind)-\(ps.count)", l = looks[kind] ?? looks["block"]!, when: When = kind == "limit" || kind == "area" ? .always : .near
                if kind == "area" || kind == "bldg" { if let a = fill(k, ps.map(\.line)) { marks.append((.area(a, l.0, kind == "area" ? 0.14 : l.1), when)) } }
                if kind != "bldg" { stroke(path(k, ps.map(\.line)), l.0, l.1, l.2, dash: l.3, dark: (0.3, l.2 + 1.4), when: when) } }
            for p in live { if let s = p.story { touchable.append((s, p.line, false)); if s === open { stroke(path("on-" + s.id, [p.line]), 0xffd696, 1, 2.2) } } } }
    }

    /// The open story's own areas; with none open, every current story's sites, fires and roads, fainter.
    private func shapes(_ s: Stories, _ at: (SIMD2<Float>, Float) -> SIMD3<Float>, _ labels: inout [Names.Name]) {
        let order = ["region", "county", "area", "city", "water", "hwy", "road", "site", "fire", "venue", "toll"]; var todo: [(shape: Shape, story: Story, dim: Bool)] = []
        if let o = board.open { todo = o.shapes.filter { order.contains($0.kind) }.sorted { order.firstIndex(of: $0.kind)! < order.firstIndex(of: $1.kind)! }.map { ($0, o, false) } }
        else if board.tab == .news, board.on(.areas) { var seen = Set<String>(); for n in board.list where board.strength(n) > 0.02 { for q in n.shapes where ["site", "fire", "road", "water"].contains(q.kind) { if seen.insert(key(q)).inserted { todo.append((q, n, true)) } } } }
        let bridge = board.open.map(bridges(of:)) ?? []
        for (q, n, dim) in todo {
            if q.kind == "region" { continue }
            let k = key(q), rings = q.rings.map { $0.map { SIMD2($0[0], $0[1]) } }, a: Float = dim ? 0.55 * Float(board.strength(n)) : 1
            var look: (line: UInt32, la: Float, fill: UInt32?, fa: Float, width: Float, dash: SIMD2<Float>?) = switch q.kind {
                case "fire": (0xff5a1f, 1, 0xff5014, 0.38, 2.5, nil)
                case "city", "area": (0xffffff, 0.9, 0xffffff, 0.07, 1.6, SIMD2(7, 5))
                case "county": (0xffffff, 0.75, 0xf2a93b, 0.06, 1.6, SIMD2(3, 5))
                case "road": dim ? (0xf2a93b, 1, nil, 0, 3.5, nil) : (0x4fc3f7, 1, nil, 0, 5, nil)
                case "hwy": (0xffffff, 0.7, nil, 0, 2.2, nil)
                case "toll": (0xffffff, 1, 0xffd23f, 0.8, 2, nil)
                case "water": (0x5ec8ff, 1, nil, 0, 3.5, nil)
                case "venue": (0xffffff, 1, 0xffffff, 0.22, 2, nil)
                default: (0xf2a93b, 1, 0xf2a93b, 0.22, 2.5, nil) }
            if q.kind == "site", let z = s.zone(n) { look.line = z; look.fill = z; look.fa = 0.24 }
            let isLine = look.fill == nil
            if let f = look.fill, let m = fill(k, rings) { marks.append((.area(m, f, look.fa * a), .always)) }
            let onBridge = !dim && q.kind == "road" && bridge.contains { $0.part == q.label || $0.file == "bridge3d.json" && (q.label ?? "").contains("Bay Bridge") } // the bridge itself shows, not a flat line over it
            if !onBridge { stroke(path(k, close: !isLine, rings), look.line, look.la * a, look.width, dash: look.dash, dark: (0.45 * a, look.width + 2)) }
            if dim { touchable += rings.map { (n, $0, isLine) } }
            else if q.kind != "toll", let name = q.label, name != "", !(q.kind == "county" && name == "Contra Costa County") {
                let p = rings.flatMap { $0 }, step = max(1, p.count / 60), text = name.replacingOccurrences(of: ": ", with: ":\n").replacingOccurrences(of: ", ", with: ",\n")
                labels.append(Names.Name(text: text, style: .init(size: 10, color: q.kind == "city" ? 0xffffff : look.line, width: 260), at: stride(from: 0, to: p.count, by: step).map { at(p[$0], 6) }, rank: 0, always: true)) }
        }
        // people counted in each community: a circle whose size follows the number
        let counted = board.open.map { [$0] } ?? (board.tab == .news && board.on(.areas) && board.newsTopic == "homeless" ? board.list.filter { board.strength($0) > 0.02 } : [])
        for n in counted { for (i, c) in n.counts.enumerated() { let r = 95 * Float(c.n).squareRoot(), ring = (0...32).map { let t = Float($0) / 16 * .pi; return SIMD2(c.xz[0] + r * cos(t), c.xz[1] + r * sin(t)) }, k = "count-\(n.id)-\(i)"
            if let a = fill(k, [ring]) { marks.append((.area(a, 0xb6ff2e, 0.42), .always)) }; stroke(path(k, close: true, [ring]), 0xd6ff85, 1, 1.6, dark: (0.45, 3.5))
            if board.open == nil { touchable.append((n, ring, false)) } else { labels.append(Names.Name(text: "\(c.label) \(c.txt)", style: .init(size: 10, color: 0xeaffc4), at: ring.map { at($0, 20) }, rank: 0, always: true)) } } }
        if board.open?.alpr == true { for flock in [false, true] { let k = "cameras\(flock)"; if paths[k] == nil { paths[k] = .some(lines?.dots(s.cameras.filter { ($0.z == 1) == flock }.map { SIMD2($0.x, $0.y) })) }; if let p = paths[k]! { marks.append((.dots(p, flock ? 0xff9ec4 : 0xc9ced4, size: 4.4), .always)) } } }
        for b in bridge { let k = b.file + b.part; if bridges[k] == nil { bridges[k] = .some(lines?.path3(Overlay.model(b.file, b.part))) }; if let p = bridges[k]! { marks.append((.line(p, 0xf2f5f8, 1, width: 0.6, dash: nil, behind: true), .always)) } }
    }
    private func key(_ q: Shape) -> String { let f = q.rings.first?.first ?? [0, 0]; return "\(q.kind)-\(q.label ?? "")-\(f[0])-\(f[1])-\(q.rings.count)" }

    // MARK: bridges: every story about one shows it standing
    private struct Models: Decodable { struct One: Decodable { let lines: [[[Float]]] }; let lines: [[[Float]]]?, bridges: [String: One]? }
    private static func model(_ file: String, _ part: String) -> [[SIMD3<Float>]] {
        guard let d = try? Files.bundled(file), let m = try? JSONDecoder().decode(Models.self, from: d) else { return [] }
        return (part == "" ? m.lines : m.bridges?[part]?.lines)?.map { $0.map { SIMD3($0[0], $0[1], $0[2]) } } ?? [] }
    private func bridges(of s: Story) -> [(file: String, part: String)] {
        guard s.kind == .issue else { return [] }; let t = ([s.title, s.text] + s.shapes.map { $0.label ?? "" }).joined(separator: " ").lowercased(); var o: [(String, String)] = []
        if s.model == "bridge3d.json" || t.contains("bay bridge") { o.append(("bridge3d.json", "")) }
        for (words, name) in [(["antioch bridge"], "Antioch Bridge"), (["benicia-martinez bridge", "benicia–martinez bridge", "benicia bridge"], "Benicia–Martinez Bridge"), (["carquinez", "zampa"], "Carquinez Bridge"), (["richmond-san rafael", "richmond–san rafael"], "Richmond–San Rafael Bridge")] where words.contains(where: t.contains) { o.append(("bridges3d.json", name)) }
        return o
    }
}
