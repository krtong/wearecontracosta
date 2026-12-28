import SwiftUI
import Observation
import simd

/// What the panels show and what a tap on them does: the tab, the open story, the moment on the time bar, the topic, the layers.
@MainActor @Observable final class Board {
    enum Tab: String, CaseIterable { case news = "News", history = "History" }
    enum Layer: String, CaseIterable { case dots, areas, towns, rail, creeks, freeways, sites, ranchos, oldmaps }

    private(set) var stories: Stories?
    private(set) var tab = Tab.news; private(set) var open: Story?; private(set) var now = Dates.year(Date()); private(set) var year = Board.start
    private(set) var newsTopic = ""; private(set) var historyTopic = ""; private(set) var list: [Story] = []; private(set) var layers: [Layer: Bool]
    var full = false // the open card shows the whole story, not just its first lines
    var menu = false; var drop: Tab?; var picker: Picker?; var scrubbing = false
    var rewinding = false // time is running back: nothing is written on the map
    enum Picker { case key, layers }
    static let start = 1700.0 // History opens before Spanish contact
    nonisolated static let firstGrant = 1823.0, firstMap = 1899.0

    @ObservationIgnored weak var renderer: Renderer?
    @ObservationIgnored var changed: (() -> Void)? // the pins, names, lines and old map follow
    @ObservationIgnored private(set) var newsScale = Scale(years: [2026, 2027], share: [0, 1], ticks: [])
    @ObservationIgnored private var greeting: Task<Void, Never>?

    init() {
        var l: [Layer: Bool] = [.dots: true, .areas: true, .towns: true, .rail: false, .creeks: false, .freeways: false, .sites: true, .ranchos: true, .oldmaps: true]
        for k in Layer.allCases { if let v = UserDefaults.standard.object(forKey: "layer-" + k.rawValue) as? Bool { l[k] = v } }
        layers = l
    }
    func load() {
        Task { do { let s = try await Task.detached(priority: .userInitiated) { try Stories() }.value
            stories = s; newsScale = .news(s.news, today: now); relist(); changed?() } catch { print("stories: \(error)") } }
    }
    func on(_ l: Layer) -> Bool { layers[l] ?? false }
    var scale: Scale { tab == .news ? newsScale : .history }
    var moment: Double { tab == .news ? now : year }
    var topic: String { tab == .news ? newsTopic : historyTopic }

    // MARK: how strongly a story shows at the moment on the bar, 0 to 1
    func strength(_ s: Story) -> Double {
        switch s.kind {
        case .site: return 1
        case .issue: guard let life = s.life else { return 1 }; let age = (now - s.y) * 365; return age < -0.5 ? 0 : max(0, 1 - age / life)
        case .history:
            let end = max(s.y, s.y2 ?? s.y), p = Scale.history.place(year), a = Scale.history.place(s.y), b = Scale.history.place(end)
            if year >= Board.firstGrant && (s.y2 ?? s.y) < Board.firstGrant { return 0 } // the rancho years show their own events, not the missions'
            return p < a - 0.001 ? 0 : p <= b ? 1 : max(0, 1 - (p - b) / 0.06) }
    }
    func color(_ s: Story) -> UInt32 { stories?.color(s, picked: tab == .news ? newsTopic : "") ?? 0xffffff }

    // MARK: rows of the lists
    struct Row: Identifiable { let id, name: String, color: UInt32?, note: String, chosen: Bool }
    var topicRows: [Row] { rows(of: tab) }
    func rows(of t: Tab) -> [Row] {
        guard let s = stories else { return [] }
        if t == .history { return [Row(id: "", name: "All history", color: nil, note: "\(s.events.count)", chosen: historyTopic == "")] + Stories.groups.compactMap { g in let n = s.events.filter { Stories.group($0).id == g.topic.id }.count
            return n == 0 ? nil : Row(id: g.topic.id, name: g.topic.name, color: g.topic.color, note: "\(n)", chosen: historyTopic == g.topic.id) } }
        let shown = s.news.filter { strength($0) > 0.02 }
        return [Row(id: "", name: "All topics", color: nil, note: "\(shown.count)", chosen: newsTopic == "")] + s.topics.compactMap { c in let n = shown.filter { s.cats($0).contains(c.id) }.count
            return n == 0 ? nil : Row(id: c.id, name: c.name, color: c.color, note: "\(n)", chosen: newsTopic == c.id) }
    }
    /// The menu's own lists: topics under News, eras under History.
    func menuRows(_ t: Tab) -> [Row] {
        guard let s = stories else { return [] }
        if t == .news { return rows(of: .news).map { Row(id: $0.id, name: $0.name, color: $0.color, note: $0.note, chosen: $0.chosen && tab == .news) } }
        let at = s.eras.lastIndex { $0.since <= year } ?? 0
        return s.eras.enumerated().map { Row(id: String($0), name: Board.eraName($1.name).title, color: nil, note: $1.since > 1700 ? String(Int($1.since.rounded())) : "", chosen: tab == .history && $0 == at) }
    }
    static func eraName(_ s: String) -> (title: String, rest: String) {
        guard let i = s.firstIndex(where: { "(:".contains($0) }) else { return (s, "") }
        return (s[..<i].trimmingCharacters(in: .whitespaces), s[s.index(after: i)...].trimmingCharacters(in: CharacterSet(charactersIn: " )")))
    }
    var era: (title: String, line: String)? {
        guard tab == .history, let s = stories, let e = s.eras.last(where: { $0.since <= year }) ?? s.eras.first else { return nil }
        let n = Board.eraName(e.name), y = year < 1769 ? (year < -200_000 ? Dates.ago(year) : year < -9700 ? "before 9700 BCE" : "before 1769") : String(Int(year.rounded()))
        return (n.title, y + (n.rest == "" ? "" : " · " + n.rest))
    }
    /// The layers that can show anything on this tab, in this year.
    var layerRows: [(layer: Layer, name: String)] {
        if tab == .news { return [(.dots, "Story dots"), (.areas, "Story outlines"), (.towns, "Town names and boundaries"), (.rail, "BART, train and bus lines"), (.creeks, "Creeks and shoreline"), (.freeways, "Freeways")] }
        var r: [(Layer, String)] = []
        if stories?.events.contains(where: { $0.xz != nil && strength($0) > 0.02 }) == true { r.append((.dots, "Event dots")) }
        if tribesShown { r.append((.towns, "Tribe names and boundaries")) }
        if year >= townsFrom { r.append((.towns, "Town names and boundaries")) }
        r.append((.sites, "Historic sites"))
        if year >= Board.firstGrant && year < 1947 { r.append((.ranchos, "Ranchos")) }
        if year >= 1868 && year < 1947 { r.append((.oldmaps, "Old map lines")) }
        return r
    }
    var tribesShown: Bool { year >= -5000 && year <= 1811 }
    @ObservationIgnored private lazy var townsFrom: Double = stories?.towns.flatMap { t in t.v.map(\.y) + (t.since.map { [$0] } ?? []) }.min() ?? 1850

    /// The stories with a pin right now.
    var pinned: [Story] {
        guard let s = stories else { return [] }; var out = on(.dots) ? list.filter { strength($0) > 0.02 } : []
        if tab == .history, on(.sites) { out += s.sites.filter { m in m.title.hasSuffix("Mount Diablo") || m.title.contains("CA-CCO") || (m.since.map { year >= $0 } ?? false) } }
        out = out.filter { $0.xz != nil }; if let o = open, o.xz != nil, !out.contains(where: { $0 === o }) { out.append(o) }
        return out
    }

    // MARK: what taps do
    private func relist() {
        guard let s = stories else { return }
        list = tab == .news ? s.news.filter { newsTopic == "" || s.cats($0).contains(newsTopic) } : s.events.filter { historyTopic == "" || Stories.group($0).id == historyTopic }
    }
    func show(_ t: Tab) {
        guard t != tab else { return }
        tab = t; open = nil; full = false; if t == .history { year = Board.start }; relist(); changed?(); whole()
    }
    func pick(topic id: String) { if tab == .news { newsTopic = id } else { historyTopic = id }; open = nil; full = false; relist(); picker = nil; changed?() }
    func choose(_ t: Tab, _ id: String) {
        fold(); show(t)
        if t == .news { pick(topic: id) } else if let i = Int(id), let e = stories?.eras[i] { close(); set(e.since > -9700 && e.since < 1700 ? 1700 : e.since) }
    }
    func toggle(_ l: Layer) { layers[l] = !on(l); UserDefaults.standard.set(on(l), forKey: "layer-" + l.rawValue); changed?() }
    func set(_ y: Double) { if tab == .news { now = y } else { year = y }; changed?() }
    /// Dragging the bar. In History it closes the open event, so the card and the map never show different years.
    func scrub(_ share: Double) { if tab == .history, open != nil { close() }; set(scale.year(min(1, max(0, share)))) }
    func select(_ s: Story, fly go: Bool = true) {
        let was = full && open != nil; open = s; full = was; fold(); picker = nil; if tab == .history && s.kind == .history { year = s.y }
        changed?(); if go { fly(s) }
    }
    func close() { open = nil; full = false; changed?() }
    /// The event before or after the open one, or before or after the moment on the bar.
    func step(_ k: Int) {
        if let o = open, let i = list.firstIndex(where: { $0 === o }) { let j = i + k; if list.indices.contains(j) { select(list[j]) }; return }
        let l = list.sorted { $0.y < $1.y }, at = open.map { $0.kind == .site ? moment : $0.y } ?? moment
        if let s = k < 0 ? l.last(where: { $0.y <= at }) ?? l.first : l.first(where: { $0.y > at }) ?? l.last { select(s) }
    }
    func canStep(_ k: Int) -> Bool { guard let o = open, let i = list.firstIndex(where: { $0 === o }) else { return open == nil }; return list.indices.contains(i + k) }

    // MARK: the menu
    /// Open for the first five seconds, so people know it is there.
    func greet() { menu = true; greeting = Task { try? await Task.sleep(for: .seconds(5)); if !Task.isCancelled { fold() } } }
    func fold() { greeting?.cancel(); greeting = nil; menu = false; drop = nil }
    func tapSeal() {
        greeting?.cancel(); greeting = nil; picker = nil
        if menu { fold(); if let r = renderer, let c = r.camera, c.view.far < c.home.far * 0.98 || length(c.view.target - c.home.target) > 500 { close(); r.home() } } else { menu = true }
    }
    func tapTab(_ t: Tab) { greeting?.cancel(); greeting = nil; drop = drop == t ? nil : t }
    /// A touch anywhere on the map folds what hangs over it; the opening showing runs its five seconds.
    func touchedMap() { picker = nil; if greeting == nil { fold() } else { drop = nil } }

    // MARK: flights
    func fly(_ s: Story) { if let r = renderer, let c = r.camera, let v = Framing.of(s, camera: c, ranchos: tab == .history && s.y >= Board.firstGrant && s.y < Board.firstMap) { r.fly(to: v, 1.6) } }
    /// A new tab starts from the whole county, seen from the side the map is turned to.
    private func whole() { guard let r = renderer, let c = r.camera, c.view.far < c.home.far * 0.7 else { return }; r.fly(to: c.whole(tilt: c.home.tilt, turns: [c.view.turn]), 1.6) }
}
