using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Features.Conversations.LeaveGroup;

public sealed class LeaveGroupHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork)
{
    public async Task HandleAsync(Guid conversationId, CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        var membership = await conversations.GetMembershipTrackedAsync(
            conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive) return;
        if (membership.Role == ConversationMemberRole.Owner)
            throw new ForbiddenException("The owner must transfer ownership before leaving.");

        membership.Leave(DateTimeOffset.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
