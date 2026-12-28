import Foundation

/// How time runs along the bar at the bottom, and how dates are written. News runs by months; History gives recent centuries more room.
struct Scale {
    struct Tick { let y: Double, name: String }
    let years, share: [Double], ticks: [Tick]

    static let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    static let history = Scale(years: [-10_000_000, -113_000, -13_000, 1500, 1769, 1850, 1900, 1950, 2000, 2026], share: [0, 0.02, 0.07, 0.21, 0.26, 0.43, 0.59, 0.76, 0.92, 1],
                               ticks: [Tick(y: -63_000, name: "Ice Age"), Tick(y: -5000, name: "Native homelands"), Tick(y: 1769, name: "1769"), Tick(y: 1900, name: "1900"), Tick(y: 1950, name: "1950"), Tick(y: 2000, name: "2000")])
    /// From the first story's month to this month.
    static func news(_ all: [Story], today: Double) -> Scale {
        let ys = all.map(\.y), a = floor(min(today, ys.min() ?? today) * 12 + 1e-6) / 12, b = ceil(max(today + 1 / 12, ys.max() ?? today) * 12 - 1e-6) / 12, n = Int(((b - a) * 12).rounded())
        return Scale(years: [a, b], share: [0, 1], ticks: (0..<n).compactMap { i in let y = a + Double(i) / 12, m = Int(((y - floor(y)) * 12).rounded()) % 12; if m % 3 != 0 { return nil }
            return Tick(y: y, name: m == 0 || i == 0 ? "\(months[m]) ’\(String(format: "%02d", Int(y + 1e-6) % 100))" : months[m]) })
    }
    func place(_ y: Double) -> Double {
        if y <= years[0] { return 0 }
        for i in 1..<years.count where y <= years[i] { return share[i - 1] + (share[i] - share[i - 1]) * (y - years[i - 1]) / (years[i] - years[i - 1]) }
        return 1
    }
    func year(_ p: Double) -> Double {
        for i in 1..<years.count where p <= share[i] { return years[i - 1] + (years[i] - years[i - 1]) * (p - share[i - 1]) / (share[i] - share[i - 1]) }
        return years.last!
    }
}

enum Dates {
    static func year(_ d: Date) -> Double { let c = Calendar(identifier: .gregorian), y = c.component(.year, from: d); return Double(y) + Double((c.ordinality(of: .day, in: .year, for: d) ?? 1) - 1) / 365 }
    static func day(_ y: Double) -> String {
        let c = Calendar(identifier: .gregorian), d = c.date(byAdding: .day, value: Int(((y - floor(y)) * 365).rounded()), to: c.date(from: DateComponents(year: Int(floor(y)), month: 1, day: 1))!)!, p = c.dateComponents([.year, .month, .day], from: d)
        return "\(Scale.months[p.month! - 1]) \(p.day!), \(p.year!)"
    }
    static func ago(_ y: Double) -> String {
        let a = 2026 - y; if a >= 1e6 { let m = (a / 1e5).rounded() / 10; return "about \(m == m.rounded() ? String(Int(m)) : String(m)) million years ago" }
        let r = Int(a >= 2e4 ? (a / 1000).rounded() * 1000 : (a / 100).rounded() * 100); return "about \(r.formatted(.number.locale(Locale(identifier: "en_US")))) years ago"
    }
    static func short(_ y: Double) -> String { y >= 0 ? String(Int(floor(y))) : y <= -20_000 ? ago(y) : "\(Int((-y).rounded())) BCE · \(ago(y))" }
    private static func span(_ a: Double, _ b: Double?) -> String {
        guard let b, b > a else { return short(a) }
        if a <= -20_000 { return ago(a).replacingOccurrences(of: " years ago", with: "") + "–" + ago(b).replacingOccurrences(of: "about ", with: "") }
        func f(_ y: Double) -> String { y < 0 ? "\(Int((-y).rounded())) BCE" : "\(Int(floor(y)))" + (a < 0 ? " CE" : "") }
        return f(a) + "–" + f(b) + (a < 0 ? " · " + ago(a) : "")
    }
    static func of(_ s: Story) -> String {
        switch s.kind {
        case .site: return s.register + (s.when != "" ? " · " + s.when : "")
        case .history: return s.undated ? "Not dated" : s.span ? span(s.y, s.y2) : s.y < 0 ? short(s.y) : s.date + (s.y2 != nil && s.y2 != s.y ? "–\(Int(s.y2!))" : "")
        case .issue: let p = s.date.split(separator: "-").compactMap { Int($0) }; return p.count == 3 ? "\(Scale.months[p[1] - 1]) \(p[2]), \(p[0])" : s.date }
    }
    /// The small label over the History bar.
    static func age(_ y: Double) -> String { y < -200_000 ? "Deep time" : y < -9700 ? "Ice Age" : y < 1769 ? "Native homelands" : String(Int(y.rounded())) }
}
