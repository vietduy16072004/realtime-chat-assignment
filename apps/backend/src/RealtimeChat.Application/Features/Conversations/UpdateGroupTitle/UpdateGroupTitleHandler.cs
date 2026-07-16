using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Contracts.Realtime;

namespace RealtimeChat.Application.Features.Conversations.UpdateGroupTitle;

public sealed class UpdateGroupTitleHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null)
{
    public async Task<ConversationDetailResponse> HandleAsync(
        Guid conversationId, string title, CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        var conversation = await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        await GroupAuthorization.RequireOwnerAsync(conversations, conversationId, userId, cancellationToken);
        ConversationSupport.UpdateGroupTitle(conversation, title, DateTimeOffset.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        var model = await conversations.GetDetailAsync(conversationId, userId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var response = ConversationSupport.ToDetail(model);
        await RealtimePublish.ToConversationAsync(
            realtimePublisher,
            realtimeAudience,
            RealtimeEventNames.ConversationUpdated,
            new ConversationUpdatedRealtimeEvent(conversationId, response),
            conversationId,
            null,
            cancellationToken);
        return response;
    }
}
