using Microsoft.Extensions.Configuration;

namespace RealtimeChat.Infrastructure.Configuration;

public sealed class ChatAssistantOptions
{
    private ChatAssistantOptions(Guid? userId) => UserId = userId;

    public Guid? UserId { get; }

    public bool IsAssistant(Guid userId) => UserId.HasValue && UserId.Value == userId;

    public static ChatAssistantOptions FromConfiguration(IConfiguration configuration)
    {
        var value = configuration["ChatAssistant:UserId"];
        return Guid.TryParse(value, out var userId) && userId != Guid.Empty
            ? new(userId)
            : new(null);
    }
}
