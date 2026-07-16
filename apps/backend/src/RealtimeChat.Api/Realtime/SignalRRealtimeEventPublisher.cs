using Microsoft.AspNetCore.SignalR;
using RealtimeChat.Application.Abstractions.Realtime;

namespace RealtimeChat.Api.Realtime;

public sealed class SignalRRealtimeEventPublisher(
    IHubContext<ChatHub> hubContext,
    ILogger<SignalRRealtimeEventPublisher> logger) : IRealtimeEventPublisher
{
    public async Task PublishToUsersAsync(
        string eventName,
        object payload,
        IReadOnlyCollection<Guid> userIds,
        Guid? conversationId,
        Guid? messageId,
        CancellationToken cancellationToken)
    {
        var recipients = userIds.Distinct().ToArray();
        if (recipients.Length == 0) return;
        try
        {
            var groups = recipients.Select(UserGroupName.For).ToArray();
            await hubContext.Clients.Groups(groups).SendAsync(
                eventName, payload, cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogWarning(
                "Realtime publish failed. EventName={EventName} ConversationId={ConversationId} MessageId={MessageId} RecipientCount={RecipientCount} ExceptionType={ExceptionType}",
                eventName,
                conversationId,
                messageId,
                recipients.Length,
                exception.GetType().Name);
        }
    }
}
