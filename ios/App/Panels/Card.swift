import SwiftUI

/// The open story, just above the bar. It opens as a short strip (topic, title, date, place); a tap shows the rest. A swipe goes to the next.
struct Card: View {
    let board: Board, story: Story, most: CGFloat
    @State private var rest = false
    @State private var copied = false
    @State private var slide: CGFloat = 0
    @State private var height: CGFloat = 0
    @Environment(\.openURL) private var openURL
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Circle().fill(Look.color(board.color(story))).frame(width: 8, height: 8)
                Text(eyebrow.uppercased()).font(Look.sans(11.5, bold: true)).tracking(0.7).foregroundStyle(Look.quiet).lineLimit(1)
                Spacer(minLength: 0)
                if story.kind != .site || story.id.hasPrefix("lm-") { icon(copied ? "checkmark" : "square.on.square", 15, "Copy link") { UIPasteboard.general.string = "https://wearecontracosta.com/#s=" + (story.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-_."))) ?? story.id)
                    copied = true; Task { try? await Task.sleep(for: .seconds(1.2)); copied = false } } }
                icon("xmark", 16, "Close") { board.close() }
            }.frame(height: 32)
            if board.full { ScrollView { whole.background(GeometryReader { g in Color.clear.onAppear { height = g.size.height }.onChange(of: g.size.height) { height = $1 } }) }.frame(height: min(height, most - 48)).scrollBounceBehavior(.basedOnSize) } else { strip }
        }.padding(.leading, 13).padding(.trailing, 6).padding(.top, 4).padding(.bottom, 9).panel(12).foregroundStyle(Look.text).contentShape(Rectangle())
            .offset(x: slide).opacity(1 - min(0.6, abs(slide) / 400))
            .onTapGesture { withAnimation(.easeOut(duration: 0.2)) { board.full.toggle() } }
            .simultaneousGesture(DragGesture(minimumDistance: 12).onChanged { if abs($0.translation.width) > abs($0.translation.height) * 1.3 { slide = $0.translation.width } }.onEnded { g in
                let k = slide < 0 ? 1 : -1, go = abs(slide) > 50 && story.kind != .site && board.canStep(k); if go { slide = CGFloat(k) * 400; board.step(k) }; withAnimation(.easeOut(duration: 0.2)) { slide = 0 } })
            .onChange(of: story.id) { rest = false; copied = false }
    }
    private var eyebrow: String { let w = story.who.map { $0 + " · " } ?? "", s = story.src.name.map { " · " + $0 } ?? ""; return w + (story.kind == .issue ? story.cat : story.era) + s }
    private func icon(_ n: String, _ s: CGFloat, _ name: String, _ go: @escaping () -> Void) -> some View { Button(action: go) { Image(systemName: n).font(.system(size: s)).foregroundStyle(Look.quiet).frame(width: 40, height: 40).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel(name) }
    private var title: some View { Text(story.title).font(Look.serif(17)).foregroundStyle(.white) }
    private var date: some View { Text(Dates.of(story)).font(Look.mono(13)).foregroundStyle(Look.quiet) }
    private var place: some View { Button { board.fly(story) } label: { HStack(spacing: 5) { Image(systemName: "scope").font(.system(size: 11)); Text(Stories.place(story)).font(Look.sans(13)).lineLimit(1) }.padding(.horizontal, 11).padding(.vertical, 5).background(.white.opacity(0.07), in: Capsule()).overlay(Capsule().strokeBorder(Look.edge)) }
        .buttonStyle(.plain).accessibilityHint("Shows it on the map") }

    private var strip: some View { VStack(alignment: .leading, spacing: 4) {
        title.lineLimit(1)
        HStack(spacing: 8) { date.lineLimit(1).layoutPriority(1); place; Spacer(minLength: 0); if story.kind != .site { turn(-1, "chevron.left", "Earlier"); turn(1, "chevron.right", "Later") } }.frame(minHeight: 38)
    } }
    private func turn(_ k: Int, _ i: String, _ name: String) -> some View { Button { board.step(k) } label: { Image(systemName: i).font(.system(size: 14)).frame(width: 42, height: 38).overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Look.edge)).contentShape(Rectangle()) }.buttonStyle(.plain).disabled(!board.canStep(k)).accessibilityLabel(name) }

    private var whole: some View { let t = Stories.split(story.text)
        return VStack(alignment: .leading, spacing: 9) {
            if let u = link(story.src.url) { Button { openURL(u) } label: { title.multilineTextAlignment(.leading) }.buttonStyle(.plain) } else { title }
            HStack(spacing: 8) { date; place }
            if t.lead != "" { words(t.lead) }
            if t.rest != "" { if rest { words(t.rest) }; Button(rest ? "Less" : "More") { rest.toggle() }.font(Look.sans(14)).foregroundStyle(Look.quiet).underline().frame(minHeight: 32).buttonStyle(.plain) }
            if story.kind == .history, let q = story.quote, q != "" { Text("“\(q)”").font(Look.sans(14.5)).italic().foregroundStyle(Look.color(0xcfd5db)).padding(.leading, 10).overlay(alignment: .leading) { Rectangle().fill(Look.edge).frame(width: 2) } }
            ForEach(Array(story.shapes.enumerated()), id: \.offset) { _, s in if let d = s.desc { Text("\(Text(s.label ?? "").font(Look.sans(13, bold: true))) \(d)").font(Look.sans(13)) } }
            if let u = link(story.src.url) { Button { openURL(u) } label: { HStack { Text("Read in \(story.src.name ?? "source")"); Spacer(); Image(systemName: "arrow.up.right") }.font(Look.sans(14, bold: true)).foregroundStyle(Look.accent).padding(.horizontal, 13).frame(minHeight: 42).overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(Look.color(0xf2a93b).opacity(0.5))).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityAddTraits(.isLink) }
            if !story.more.isEmpty { Rectangle().fill(Look.edge).frame(height: 1); Text("RELATED").font(Look.sans(11.5, bold: true)).tracking(0.7).foregroundStyle(Look.quiet)
                ForEach(Array(story.more.enumerated()), id: \.offset) { _, m in if let u = link(m.url) { Button { openURL(u) } label: { Text("\(m.name ?? "") · \(m.title ?? "") ↗").font(Look.sans(13.5)).foregroundStyle(Look.color(0xcfd5db)).multilineTextAlignment(.leading).padding(.vertical, 3) }.buttonStyle(.plain).accessibilityAddTraits(.isLink) } } }
            if story.kind != .site { HStack { long(-1, "‹ Earlier"); Spacer(); long(1, "Later ›") } }
        }.padding(.trailing, 7).frame(maxWidth: .infinity, alignment: .leading) }
    private func words(_ s: String) -> some View { Text(s).font(Look.sans(14.5)).lineSpacing(4).foregroundStyle(Look.color(0xd4d8e0)).fixedSize(horizontal: false, vertical: true) }
    private func long(_ k: Int, _ n: String) -> some View { Button(n) { board.step(k) }.font(Look.sans(14)).padding(.horizontal, 14).frame(minHeight: 40).overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(Look.edge)).buttonStyle(.plain).disabled(!board.canStep(k)) }
    private func link(_ s: String?) -> URL? { s.flatMap { URL(string: $0) }.flatMap { ["https", "http"].contains($0.scheme) ? $0 : nil } }
}
