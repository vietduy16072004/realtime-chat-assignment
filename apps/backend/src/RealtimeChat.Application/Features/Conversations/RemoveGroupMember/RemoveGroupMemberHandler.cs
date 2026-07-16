using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Features.Conversations.RemoveGroupMember;

public sealed class RemoveGroupMemberHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork)
{
    public async Task HandleAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken)
    {
        var ownerId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        await GroupAuthorization.RequireOwnerAsync(conversations, conversationId, ownerId, cancellationToken);
        if (userId == ownerId) throw new ValidationException("The owner cannot remove themselves.");

        var membership = await conversations.GetMembershipTrackedAsync(conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive) return;
        if (membership.Role == ConversationMemberRole.Owner)
            throw new ValidationException("The active owner cannot be removed.");

        membership.Leave(DateTimeOffset.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
