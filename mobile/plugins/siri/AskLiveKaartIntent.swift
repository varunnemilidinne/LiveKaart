// "Hey Siri, Ask LiveKaart": Siri hears the question, this intent sends the
// text to the same voice brain the in-app mic uses (/chat/speak), and Siri
// speaks the "spoken" sentence back. No login: answers only, actions never run.
import AppIntents
import Foundation

@available(iOS 16.0, *)
struct AskLiveKaartIntent: AppIntent {
    static var title: LocalizedStringResource = "Ask LiveKaart"
    static var description = IntentDescription("Ask LiveKaart about grocery deals and prices near you.")

    @Parameter(title: "Question", requestValueDialog: "What do you want to find?")
    var question: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        var request = URLRequest(url: URL(string: "https://api.livekaart.com/chat/speak")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["message": question])

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {
                return .result(dialog: "LiveKaart is busy right now. Please try again in a minute.")
            }
            struct Reply: Decodable { let spoken: String }
            let reply = try JSONDecoder().decode(Reply.self, from: data)
            return .result(dialog: IntentDialog(stringLiteral: reply.spoken))
        } catch {
            return .result(dialog: "I couldn't reach LiveKaart. Please check your connection.")
        }
    }
}

@available(iOS 16.0, *)
struct LiveKaartShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AskLiveKaartIntent(),
            phrases: ["Ask \(.applicationName)", "Search \(.applicationName)"],
            shortTitle: "Ask LiveKaart",
            systemImageName: "cart"
        )
    }
}
