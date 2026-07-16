using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Features.Conversations.TransferGroupOwnership;

public sealed class TransferGroupOwnershipHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork)
{
    public async Task HandleAsync(Guid conversationId, Guid newOwnerUserId, CancellationToken cancellationToken)
    {
        var ownerId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        var owner = await GroupAuthorization.RequireOwnerAsync(
            conversations, conversationId, ownerId, cancellationToken);
        if (newOwnerUserId == ownerId)
            throw new ValidationException("The new owner must be a different active member.");

        var target = await conversations.GetMembershipTrackedAsync(
            conversationId, newOwnerUserId, cancellationToken);
        if (target is null || !target.IsActive)
            throw new ValidationException("The new owner must be an active group member.");

        owner.ChangeRole(ConversationMemberRole.Member);
        target.ChangeRole(ConversationMemberRole.Owner);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
