using RealtimeChat.Application.Abstractions.Realtime;

namespace RealtimeChat.Application.Features.Realtime;

internal static class RealtimePublish
{
    public static async Task BestEffortAsync(Func<Task> action)
    {
        try
        {
            await action();
        }
        catch
        {
            // Realtime is best-effort. Persistence has already completed.
        }
    }

    public static async Task ToConversationAsync(
        IRealtimeEventPublisher? publisher,
        IRealtimeAudienceRepository? audience,
        string eventName,
        object payload,
        Guid conversationId,
        Guid? messageId,
        CancellationToken cancellationToken)
    {
        if (publisher is null || audience is null) return;
        try
        {
            var recipients = await audience.GetActiveConversationMemberUserIdsAsync(
                conversationId, cancellationToken);
            await publisher.PublishToUsersAsync(
                eventName, payload, recipients, conversationId, messageId, cancellationToken);
        }
        catch
        {
            // Realtime is best-effort. Persistence has already completed.
        }
    }

    public static async Task ToUsersAsync(
        IRealtimeEventPublisher? publisher,
        string eventName,
        object payload,
        IReadOnlyCollection<Guid> recipients,
        Guid conversationId,
        CancellationToken cancellationToken)
    {
        if (publisher is null || recipients.Count == 0) return;
        try
        {
            await publisher.PublishToUsersAsync(
                eventName, payload, recipients, conversationId, null, cancellationToken);
        }
        catch
        {
            // Realtime is best-effort. Persistence has already completed.
        }
    }
}
