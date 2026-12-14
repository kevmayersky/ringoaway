// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "RingoAway",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "RingoAway", targets: ["RingoAway"]),
    ],
    targets: [
        .target(
            name: "RingoAway",
            path: "Sources/RingoAway",
            resources: [.copy("Resources/hearing-notch-golden.json")]
        ),
        .testTarget(name: "RingoAwayTests", dependencies: ["RingoAway"], path: "Tests/RingoAwayTests"),
    ]
)
