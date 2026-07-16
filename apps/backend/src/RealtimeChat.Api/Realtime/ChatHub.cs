using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Contracts.Realtime;

namespace RealtimeChat.Api.Realtime;

[Authorize]
public sealed class ChatHub(
    IRealtimeConnectionTracker tracker,
    IRealtimeAudienceRepository audience,
    IRealtimeEventPublisher publisher,
    ILogger<ChatHub> logger) : Hub
{
    public override async Task OnConnectedAsync()
    {
        var userId = GetUserId();
        await Groups.AddToGroupAsync(Context.ConnectionId, UserGroupName.For(userId));
        var result = tracker.Add(userId, Context.ConnectionId);
        if (result.TransitionedOnline)
            await PublishPresenceAsync(userId, true);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        try
        {
            var result = tracker.Remove(Context.ConnectionId);
            if (result.TransitionedOffline && result.UserId.HasValue)
                await PublishPresenceAsync(result.UserId.Value, false);
        }
        finally
        {
            await base.OnDisconnectedAsync(exception);
        }
    }

    private Guid GetUserId()
    {
        var value = Context.User?.FindFirstValue(JwtRegisteredClaimNames.Sub)
            ?? Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(value, out var userId))
        {
            Context.Abort();
            throw new HubException("Authenticated user id is invalid.");
        }
        return userId;
    }

    private async Task PublishPresenceAsync(Guid userId, bool isOnline)
    {
        try
        {
            var cancellationToken = isOnline ? Context.ConnectionAborted : CancellationToken.None;
            var peers = await audience.GetConversationPeerUserIdsAsync(userId, cancellationToken);
            var recipients = peers.Append(userId).Distinct().ToArray();
            await publisher.PublishToUsersAsync(
                RealtimeEventNames.PresenceChanged,
                new UserPresenceChangedRealtimeEvent(userId, isOnline, DateTimeOffset.UtcNow),
                recipients,
                null,
                null,
                cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogWarning(
                "Presence publish failed. UserId={UserId} IsOnline={IsOnline} ExceptionType={ExceptionType}",
                userId,
                isOnline,
                exception.GetType().Name);
        }
    }
}
