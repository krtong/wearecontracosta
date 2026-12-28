import Foundation
import simd

/// The website's own stories (news.json, categories.json, bounds/) as the app reads them. Positions are metres from the middle of
/// the map, x east and z south, as in the files.
struct Source: Decodable { let name: String?, title: String?, url: String? }

struct Shape: Decodable {
    let kind: String, label: String?, rings: [[[Float]]], desc: String?
}

final class Story: Identifiable {
    enum Kind { case issue, history, site }
    let id: String, kind: Kind, title: String, text: String, cat: String, era: String, date: String, y: Double, y2: Double?
    let xz: SIMD2<Float>?, place: String, src: Source, more: [Source], quote: String?, who: String?, shapes: [Shape]
    let life: Double?, span: Bool, undated: Bool, cats: [String], topic: String, overlays: [String], view: String?, model: String?
    let counts: [Count], alpr: Bool
    let register: String, when: String, address: String, since: Double? // historic sites and land grants
    struct Count: Decodable { let label: String, n: Double, txt: String, xz: [Float] }

    fileprivate struct Raw: Decodable {
        let id: String, kind: String, title: String, text: String?, cat: String?, era: String?, date: String, y: Double, y2: Double?, xz: [Float]?, `where`: String?
        let src: Source?, more: [Source]?, quote: String?, who: String?, shapes: [Piece]?, life: Double?, span: Bool?, undated: Bool?, cats: [String]?, topic: String?, overlays: [String]?, view: String?, model3d: String?, counts: [Count]?, alpr: Bool?
        /// A story's own shape, or the number of one that several stories share.
        enum Piece: Decodable { case own(Shape), shared(Int)
            init(from d: Decoder) throws { let c = try d.singleValueContainer(); if let i = try? c.decode(Int.self) { self = .shared(i) } else { self = .own(try c.decode(Shape.self)) } } }
    }
    fileprivate init(_ r: Raw, shared: [Shape]) {
        id = r.id; kind = r.kind == "issue" ? .issue : .history; title = r.title; text = r.text ?? ""; cat = r.cat ?? ""; era = r.era ?? ""; date = r.date; y = r.y; y2 = r.y2
        xz = r.xz.map { SIMD2($0[0], $0[1]) }; place = r.where ?? ""; src = r.src ?? Source(name: nil, title: nil, url: nil); more = r.more ?? []; quote = r.quote; who = r.who
        shapes = (r.shapes ?? []).compactMap { switch $0 { case .own(let s): return s; case .shared(let i): return shared.indices.contains(i) ? shared[i] : nil } }
        life = r.life; span = r.span ?? false; undated = r.undated ?? false; cats = r.cats ?? []; topic = r.topic ?? ""; overlays = r.overlays ?? []; view = r.view; model = r.model3d; counts = r.counts ?? []; alpr = r.alpr ?? false
        register = ""; when = ""; address = ""; since = nil
    }
    /// A historic site, a land grant or a town map: something on the History map that is not an event.
    init(site id: String, title: String, text: String, era: String, register: String, when: String, address: String = "", at: SIMD2<Float>?, since: Double? = nil, shapes: [Shape] = [], src: Source, more: [Source] = []) {
        self.id = id; kind = .site; self.title = title; self.text = text; self.era = era; self.register = register; self.when = when; self.address = address; xz = at; self.since = since; self.shapes = shapes; self.src = src; self.more = more
        cat = ""; date = ""; y = since ?? 0; y2 = nil; place = "town"; quote = nil; who = nil; life = nil; span = false; undated = false; cats = []; topic = ""; overlays = []; view = nil; model = nil; counts = []; alpr = false
    }
}

struct Rancho { let story: Story, name: String, granted: Double, patented: Double, firstSurvey: Double?, rings: [[SIMD2<Float>]], at: SIMD2<Float> }
struct Tribe { let name: String, language: Bool, group: String, at: SIMD2<Float> }
struct Way { let color: UInt32, parts: [[SIMD2<Float>]], agency: String, type: Int, canal: Bool, named: Bool }
struct Far { let color: UInt32, parts: [[SIMD3<Float>]], type: Int } // routes in the other counties carry their own heights
struct Sheet { let group: String, year: Double, towns: [Story], lines: [(line: [SIMD2<Float>], until: Double)] }
struct Topic { let id, name: String, color: UInt32? }

struct Town: Decodable {
    struct Version: Decodable { let y: Double, r: [[[Float]]]?, l: [[Float]]? }
    let n: String, k: String, inc: String?, end: Double?, c: [Float], p: [Float]?, v: [Version]
    var city: Bool { k == "city" }
    var since: Double? { inc.map { let q = $0.split(separator: "-").compactMap { Double($0) }; return q.count == 3 ? q[0] + (q[1] - 1 + (q[2] - 1) / 31) / 12 : 1e9 } }
    func version(_ y: Double) -> Int? { if let e = end, y >= e { return nil }; return v.lastIndex { $0.y <= y } }
}

/// One edition of a town's printed map: Sanborn sheets, recorded plats and the 1938 tract maps.
struct TownMap { struct Piece { let kind: String, line: [SIMD2<Float>], until: Double?, story: Story? }
    let group: String, year: Double, pieces: [Piece] }

private func flat(_ r: [[Float]]) -> [SIMD2<Float>] { r.map { SIMD2($0[0], $0[1]) } }
func hex(_ s: String) -> UInt32 { UInt32(s.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0xffffff }

/// Everything the panels show, read once.
final class Stories: @unchecked Sendable {
    let news, events, sites: [Story], ranchos: [Rancho], tribes: [Tribe], borders: [[SIMD2<Float>]], sheets: [String: [Sheet]], towns: [Town]
    let roads, routes, creeks: [Way], shore: [[SIMD2<Float>]], away: [Far], cameras: [SIMD3<Float>] // cameras: x, z, and 1 when made by Flock
    let topics: [Topic]; private let tags, byTopic: [String: [String]]
    let eras: [(name: String, since: Double)]

    static let groups: [(topic: Topic, cats: [String])] = [
        (Topic(id: "native", name: "Native peoples", color: 0xe8a75a), ["indigenous"]), (Topic(id: "colonial", name: "Spanish and Mexican era", color: 0xd0644a), ["mission", "rancho", "exploration"]),
        (Topic(id: "towns", name: "Towns and settlement", color: 0xf1e3b3), ["town", "settlement", "firsts"]), (Topic(id: "transport", name: "Railroads and transport", color: 0x4ea3ff), ["railroad", "transport"]),
        (Topic(id: "work", name: "Farms, mines and industry", color: 0xffd23f), ["agriculture", "industry", "mining", "land_use"]), (Topic(id: "nature", name: "Land, water and parks", color: 0x3ddc84), ["landscape", "water", "parks", "mount_diablo"]),
        (Topic(id: "disasters", name: "Earthquakes, fires, floods and drought", color: 0xff7a1a), ["disaster_quake", "disaster_flood", "disaster_drought", "disaster_fire"]), (Topic(id: "war", name: "War", color: 0x9aa9bb), ["war"]),
        (Topic(id: "society", name: "People, rights and government", color: 0xb98cff), ["civil_rights", "people", "culture", "government"])]
    private static let groupOf = Dictionary(groups.flatMap { g in g.cats.map { ($0, g.topic) } }, uniquingKeysWith: { a, _ in a })
    static func group(_ s: Story) -> Topic { groupOf[s.cat] ?? groups[2].topic }

    private struct File: Decodable {
        struct Layers: Decodable {
            struct Mark: Decodable { let id: String, title: String, reg: String, addr: String?, xz: [Float], src: Source, text: String?, wurl: String?, wtitle: String?, y0: Double?, when: String? }
            struct Grant: Decodable { let name: String, granted: Double, patented: Double, firstSurvey: Double?, km2: Double, text: String, rings: [[[Float]]], xz: [Float], src: Source? }
            struct Printed: Decodable { let grp: String, year: Double, lines: [[[Float]]], lu: [Double?]?, towns: [[[Float]]], src: Source }
            struct Regions: Decodable { let ranchos: [Grant], sheets: [Printed], src: [Source] }
            struct Name: Decodable { let name: String, lang: Bool, group: String, xz: [Float] }
            struct Tribes: Decodable { let lines: [[[Float]]], names: [Name] }
            struct Line: Decodable { let name: String?, canal: Bool?, agency: String?, type: Int?, color: String?, parts: [[[Float]]] }
            struct Plates: Decodable { let pts: [[Float]] }
            let landmarks: [Mark], regions: Regions, tribes: Tribes, roads: [Line], routes: [Line], routes_out: [Line], creeks: [Line], shore: [[[Float]]], alpr: Plates
        }
        let items: [Story.Raw], sharedShapes: [Shape], layers: Layers
    }
    private struct Topics: Decodable { let categories: [[String]], tags: [String: [String]], topics: [String: [String]] }
    private struct Places: Decodable { let places: [Town] }

    init() throws {
        let f = try JSONDecoder().decode(File.self, from: Files.bundled("news.json")), t = try JSONDecoder().decode(Topics.self, from: Files.bundled("categories.json")), L = f.layers
        let all = f.items.map { Story($0, shared: f.sharedShapes) }
        news = all.filter { $0.kind == .issue }; events = all.filter { $0.kind == .history }
        topics = t.categories.map { Topic(id: $0[0], name: $0[1], color: hex($0[2])) }; tags = t.tags; byTopic = t.topics
        towns = try JSONDecoder().decode(Places.self, from: Files.bundled("places.json")).places
        sites = L.landmarks.map { m in
            let wiki = m.wurl.map { Source(name: "Wikipedia", title: m.wtitle, url: $0) }
            return Story(site: m.id, title: m.title, text: m.text ?? "", era: "Historic site", register: m.reg, when: m.when ?? "", address: m.addr ?? "", at: SIMD2(m.xz[0], m.xz[1]), since: m.y0,
                         src: wiki ?? m.src, more: wiki == nil ? [] : [Source(name: "Wikipedia", title: m.src.title, url: m.src.url)]) }
        let book = L.regions.src
        ranchos = L.regions.ranchos.map { r in
            let own = r.src?.url != nil, size = r.km2 == r.km2.rounded() ? String(Int(r.km2)) : String(r.km2), y = { (v: Double) in String(Int(v)) }
            let s = Story(site: "rancho-" + r.name, title: r.name, text: r.text + " About \(size) km² of it lies in today’s county.", era: "Land grant", register: "Rancho", when: "Granted \(y(r.granted)) · patented \(y(r.patented))",
                          at: SIMD2(r.xz[0], r.xz[1]), shapes: [Shape(kind: "rancho", label: nil, rings: r.rings, desc: nil)], src: own ? r.src! : book[0], more: own ? [book[0]] : [])
            return Rancho(story: s, name: r.name.replacingOccurrences(of: "Rancho ", with: "", options: .anchored), granted: r.granted, patented: r.patented, firstSurvey: r.firstSurvey, rings: r.rings.map(flat), at: SIMD2(r.xz[0], r.xz[1])) }
        sheets = Dictionary(grouping: L.regions.sheets.enumerated().map { n, q in
            Sheet(group: q.grp, year: q.year, towns: q.towns.enumerated().map { i, r in
                Story(site: "sheet-\(n)-\(i)", title: "Built-up area in \(Int(q.year))", text: "The area drawn as built up (streets and buildings) on the \(q.src.title ?? "map").", era: "Towns and tracts", register: "USGS map", when: String(Int(q.year)), at: nil,
                      shapes: [Shape(kind: "built", label: nil, rings: [r], desc: nil)], src: q.src) },
                  lines: q.lines.enumerated().map { i, l in (flat(l), (q.lu.flatMap { $0.indices.contains(i) ? $0[i] : nil }).flatMap { $0 > 0 ? $0 : nil } ?? 1e9) }) }, by: \.group).mapValues { $0.sorted { $0.year < $1.year } }
        tribes = L.tribes.names.map { Tribe(name: $0.name, language: $0.lang, group: $0.group, at: SIMD2($0.xz[0], $0.xz[1])) }; borders = L.tribes.lines.map(flat)
        // a route without a color of its own takes its agency's
        var agency: [String: UInt32] = ["bart": 0x33a1d6, "capcorridor": 0xc7d8e8, "muni": 0xd9363e, "caltrain": 0xe31837, "samtrans": 0xe0502a, "vta": 0x2a9fd8]
        for r in L.routes + L.routes_out { if let a = r.agency, agency[a] == nil, let c = r.color, c != "", c != "000000" { agency[a] = hex(c) } }
        func color(_ r: File.Layers.Line) -> UInt32 { if let c = r.color, c != "", c != "000000", c != "FFFFFF" { return hex(c) }; return agency[r.agency ?? ""] ?? 0x7fd1ff }
        roads = L.roads.map { Way(color: 0xd2d7de, parts: $0.parts.map(flat), agency: "", type: 0, canal: false, named: true) }
        routes = L.routes.map { Way(color: color($0), parts: $0.parts.map(flat), agency: $0.agency ?? "", type: $0.type ?? 3, canal: false, named: true) }
        away = L.routes_out.map { r in Far(color: color(r), parts: r.parts.map { $0.map { SIMD3($0[0], $0[1], $0[2]) } }, type: r.type ?? 3) }
        creeks = L.creeks.map { Way(color: 0x5ec8ff, parts: $0.parts.map(flat), agency: "", type: 0, canal: $0.canal ?? false, named: ($0.name ?? "") != "") }
        shore = L.shore.map(flat); cameras = L.alpr.pts.map { SIMD3($0[0], $0[1], $0[2]) }
        var first: [String: Double] = [:]; for e in events where e.era != "" { first[e.era] = min(first[e.era] ?? 1e12, e.y) }
        eras = first.map { ($0.key, $0.value) }.sorted { $0.1 < $1.1 }
    }

    // MARK: topics
    func cats(_ s: Story) -> [String] { tags[s.id] ?? (s.cats.isEmpty ? byTopic[s.topic] ?? [] : s.cats) }
    /// The color of a story's dot: its topic's, or the one picked under Key when it is one of its topics.
    func color(_ s: Story, picked: String = "") -> UInt32 {
        switch s.kind {
        case .history: return Stories.group(s).color!
        case .site: return 0xc98b4a
        case .issue: let c = cats(s), k = picked != "" && c.contains(picked) ? picked : c.first ?? ""; return topics.first { $0.id == k }?.color ?? 0xf2a93b }
    }
    /// Building sites take the zone colors of city plans: homes green, shops blue, industry yellow.
    func zone(_ s: Story) -> UInt32? { let c = cats(s)
        return c.contains("housing") && (c.contains("growth") || c.count == 1) ? 0x4cd964 : c.contains("industry") || c.contains("power") ? 0xffd23f : c.contains("commerce") ? 0x4f8dff : nil }

    /// What the story's place button says.
    static func place(_ s: Story) -> String {
        if s.kind == .site { return s.address != "" ? s.address : s.title }
        let sh = s.shapes; func named(_ k: [String]) -> String? { sh.first { k.contains($0.kind) && ($0.label ?? "") != "" }?.label }
        if sh.filter({ $0.kind == "road" }).count > 2 || sh.contains(where: { $0.kind == "region" }) { return sh.contains { ($0.label ?? "").contains("Bridge") } ? "Bay Area bridges" : "Bay Area" }
        return named(["site", "fire", "road", "water", "toll"]) ?? named(["area", "city"]) ?? named(["venue"]) ?? (s.place == "county" || sh.contains { $0.kind == "county" } ? "Contra Costa County" : s.kind == .history ? "Approximate area" : "On the map")
    }

    /// The first two sentences, and the rest.
    static func split(_ text: String) -> (lead: String, rest: String) {
        let short = ["Mt.", "Mr.", "Mrs.", "Ms.", "Lt.", "Sgt.", "Gov.", "Sen.", "Rep.", "Ft.", "Supv.", "Prop.", "Props.", "No.", "Nos.", "St.", "Ave.", "Blvd.", "Rd.", "Dr.", "Inc.", "Co.", "Corp.", "Jr.", "Sr.", "U.S.", "a.m.", "p.m."]
        var out: [String] = [], cur = ""; let words = text.split(separator: " ", omittingEmptySubsequences: true)
        for (i, w) in words.enumerated() { cur += cur.isEmpty ? String(w) : " " + w
            guard let e = w.last(where: { !"”\")’".contains($0) }), ".!?".contains(e), !short.contains(String(w)) else { continue }
            if i + 1 < words.count, let n = words[i + 1].first, n.isNumber || n.isLowercase { continue }
            out.append(cur); cur = "" }
        if !cur.isEmpty { out.append(cur) }
        return (out.prefix(2).joined(separator: " "), out.dropFirst(2).joined(separator: " "))
    }

    // MARK: the old town maps, read the first time their years are shown
    private struct Edition: Decodable { struct Feat: Decodable { let c: String, lab: String?, ac: Double?, u: Double?, ringDeltas: [Float]?, line: [[Float]]? }
        let grp: String, year: Double, place: String, feats: [Feat], src: Source }
    static func townMaps() throws -> [String: [TownMap]] {
        let all = try JSONDecoder().decode([Edition].self, from: Files.bundled("towns.json"))
        return Dictionary(grouping: all.enumerated().map { n, q in TownMap(group: q.grp, year: q.year, pieces: q.feats.enumerated().map { i, f in
            var line = f.line.map(flat) ?? []
            if let d = f.ringDeltas { var p = SIMD2<Float>(0, 0); for j in stride(from: 0, to: d.count - 1, by: 2) { p += SIMD2(d[j], d[j + 1]); line.append(p) }; if let a = line.first { line.append(a) } }
            var s: Story?
            if f.ringDeltas != nil, ["own", "area", "tract"].contains(f.c) { let area = f.c == "area", title = q.src.title ?? "map", lab = f.lab ?? ""
                let acres = f.ac.map { " The map gives \($0 == $0.rounded() ? String(Int($0)) : String($0)) acres." } ?? ""
                s = Story(site: "town-\(n)-\(i)", title: area ? "\(q.place) as mapped in \(Int(q.year))" : lab != "" ? lab : f.c == "own" ? "Unnamed holding" : "\(q.place) tract",
                          text: area ? "The part of \(q.place) drawn on the \(title)." : (lab != "" ? lab + " on the " : "As drawn on the ") + title + "." + acres,
                          era: "Towns and tracts", register: String(title.split(separator: ",").first ?? ""), when: String(Int(q.year)), at: nil, shapes: [Shape(kind: "built", label: nil, rings: [line.map { [$0.x, $0.y] }], desc: nil)], src: q.src) }
            return TownMap.Piece(kind: f.c, line: line, until: f.u, story: s) }) }, by: \.group).mapValues { $0.sorted { $0.year < $1.year } }
    }
}
