using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;

namespace RealtimeChat.Application.Features.Conversations.GetConversation;

public sealed class GetConversationHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations)
{
    public async Task<ConversationDetailResponse> HandleAsync(Guid conversationId, CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        var membership = await conversations.GetMembershipTrackedAsync(conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive)
            throw new ForbiddenException("Only active conversation members can view this conversation.");

        var model = await conversations.GetDetailAsync(conversationId, userId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        return ConversationSupport.ToDetail(model);
    }
}
