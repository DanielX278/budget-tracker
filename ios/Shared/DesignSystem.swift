import SwiftUI

// MARK: - Kinetic Porcelain Atelier Design Tokens (DESIGN.md)

public enum CompanionColors {
    public static let canvasPorcelain = Color(hex: 0xFCFCFA)
    public static let surfaceStone = Color(hex: 0xF4F3EF)
    public static let surfaceStoneHover = Color(hex: 0xECEAE4)
    public static let surfaceElevated = Color(hex: 0xFFFFFF)
    public static let borderHairline = Color(hex: 0xE4E2DC)

    public static let inkPrimary = Color(hex: 0x16181D)
    public static let inkSecondary = Color(hex: 0x474C57)
    public static let inkMuted = Color(hex: 0x656B78)

    public static let oceanContainer = Color(hex: 0xE8F4FD)
    public static let oceanInk = Color(hex: 0x0C4A6E)
    public static let oceanAccent = Color(hex: 0x0369A1)

    public static let surplusContainer = Color(hex: 0xE7F8F0)
    public static let surplusInk = Color(hex: 0x064E3B)
    public static let surplusAccent = Color(hex: 0x047857)

    public static let triageContainer = Color(hex: 0xFEF5E4)
    public static let triageInk = Color(hex: 0x78350F)
    public static let triageAccent = Color(hex: 0xB45309)

    public static let alertContainer = Color(hex: 0xFFEBEF)
    public static let alertInk = Color(hex: 0x881337)
    public static let alertAccent = Color(hex: 0xBE123C)
}

public enum AtmosphereTheme: String {
    case ocean
    case surplus
    case triage
    case alert

    public var container: Color {
        switch self {
        case .ocean: return CompanionColors.oceanContainer
        case .surplus: return CompanionColors.surplusContainer
        case .triage: return CompanionColors.triageContainer
        case .alert: return CompanionColors.alertContainer
        }
    }

    public var labelInk: Color {
        switch self {
        case .ocean: return CompanionColors.oceanInk
        case .surplus: return CompanionColors.surplusInk
        case .triage: return CompanionColors.triageInk
        case .alert: return CompanionColors.alertInk
        }
    }

    public var accent: Color {
        switch self {
        case .ocean: return CompanionColors.oceanAccent
        case .surplus: return CompanionColors.surplusAccent
        case .triage: return CompanionColors.triageAccent
        case .alert: return CompanionColors.alertAccent
        }
    }

    public var fluxStrands: [Color] {
        switch self {
        case .ocean:
            return [Color(hex: 0x006BA6), Color(hex: 0x0096C7), Color(hex: 0x2EC4B6)]
        case .surplus:
            return [Color(hex: 0x1B6B4A), Color(hex: 0x2D9B6E), Color(hex: 0x52B788)]
        case .triage:
            return [Color(hex: 0xE03E41), Color(hex: 0xE87A1E), Color(hex: 0xD4A00F)]
        case .alert:
            return [Color(hex: 0xB81424), Color(hex: 0xE55322), Color(hex: 0xD98A16)]
        }
    }
}

public enum CompanionFonts {
    public static func display(_ size: CGFloat = 32) -> Font {
        .custom("Manrope-Bold", size: size)
    }

    public static func title(_ size: CGFloat = 20) -> Font {
        .custom("Manrope-Bold", size: size)
    }

    public static func semibold(_ size: CGFloat = 14) -> Font {
        .custom("Manrope-SemiBold", size: size)
    }

    public static func body(_ size: CGFloat = 15) -> Font {
        .custom("Manrope-Regular", size: size)
    }

    public static func mono(_ size: CGFloat = 12.5) -> Font {
        .custom("JetBrainsMono-Medium", size: size)
    }
}

public extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}

/// Subtle multi-strand harmonic Flux Knot ribbon matching Budget Tracker DESIGN.md.
public struct FluxKnotRibbonView: View {
    public let atmosphere: AtmosphereTheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(atmosphere: AtmosphereTheme) {
        self.atmosphere = atmosphere
    }

    public var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion)) { timeline in
            let elapsed = reduceMotion ? 0.0 : timeline.date.timeIntervalSinceReferenceDate
            let phase = (elapsed.truncatingRemainder(dividingBy: 11.0) / 11.0) * Double.pi * 2.0
            Canvas { context, size in
                let w = size.width
                let h = size.height
                guard w > 0, h > 0 else { return }

                let strands = 9
                let steps = 28
                let palette = atmosphere.fluxStrands

                for i in 0..<strands {
                    let tStrand = Double(i) / Double(max(strands - 1, 1))
                    let baseColor = palette[i % palette.count]
                    let opacity = 0.16 + sin(tStrand * .pi) * 0.24
                    let lineWidth = 1.2 + 0.7 * sin(tStrand * .pi)

                    var path = Path()
                    let yOffset = h * (0.24 + tStrand * 0.52)
                    let amp = h * (0.14 + 0.08 * sin(tStrand * .pi))
                    let freq = 1.65 + tStrand * 0.45
                    let strandPhase = phase + tStrand * 1.4

                    for s in 0...steps {
                        let u = Double(s) / Double(steps)
                        let x = u * w
                        let envelope = sin(u * .pi)
                        let wave = sin(u * freq * 2.0 * .pi + strandPhase)
                        let harmonic = 0.35 * sin(u * 3.1 * .pi - strandPhase * 0.7)
                        let y = yOffset + (wave + harmonic) * amp * (0.35 + 0.65 * envelope)
                        if s == 0 {
                            path.move(to: CGPoint(x: x, y: y))
                        } else {
                            path.addLine(to: CGPoint(x: x, y: y))
                        }
                    }

                    context.stroke(
                        path,
                        with: .color(baseColor.opacity(opacity)),
                        style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round)
                    )
                }
            }
        }
        .allowsHitTesting(false)
    }
}

public struct PillBadge: View {
    public let text: String
    public let fill: Color
    public let ink: Color

    public init(_ text: String, fill: Color, ink: Color) {
        self.text = text
        self.fill = fill
        self.ink = ink
    }

    public var body: some View {
        Text(text)
            .font(CompanionFonts.semibold(12))
            .monospacedDigit()
            .foregroundColor(ink)
            .padding(.horizontal, 11)
            .padding(.vertical, 5)
            .background(Capsule().fill(fill))
    }
}
