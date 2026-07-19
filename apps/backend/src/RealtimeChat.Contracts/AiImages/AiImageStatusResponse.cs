namespace RealtimeChat.Contracts.AiImages;

public sealed record AiImageStatusResponse(
    bool Enabled,
    bool Configured,
    string Provider,
    string ConfiguredModel,
    string ConnectionStatus,
    string ModelStatus,
    string GenerationStatus,
    string Message);
