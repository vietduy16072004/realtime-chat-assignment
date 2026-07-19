using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;

namespace RealtimeChat.Application.Features.Conversations.AddGroupMember;

public sealed class AddGroupMemberHandler(
    ICurrentUser currentUser,
    IUserRepository users,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    GroupSystemMessageWriter? systemMessages = null)
{
    public async Task<ConversationDetailResponse> HandleAsync(
        Guid conversationId, Guid newUserId, CancellationToken cancellationToken)
    {
        var ownerId = ConversationSupport.GetCurrentUserId(currentUser);
        await GroupAuthorization.RequireGroupAsync(conversations, conversationId, cancellationToken);
        await GroupAuthorization.RequireOwnerAsync(conversations, conversationId, ownerId, cancellationToken);
        if (newUserId == Guid.Empty) throw new ValidationException("User id is required.");

        var user = await users.GetByIdAsync(newUserId, cancellationToken);
        if (user is null) throw new NotFoundException("User was not found.");
        if (user.Status != UserStatus.Active) throw new ValidationException("User is not active.");

        var membership = await conversations.GetMembershipTrackedAsync(conversationId, newUserId, cancellationToken);
        var changed = false;
        if (membership is null)
        {
            var member = new ConversationMember(
                conversationId, newUserId, ConversationMemberRole.Member, DateTimeOffset.UtcNow);
            var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
                ?? throw new NotFoundException("Conversation was not found.");
            await conversations.AddAsync(conversation, new[] { member }, cancellationToken);
            changed = true;
        }
        else if (!membership.IsActive)
        {
            membership.Rejoin(ConversationMemberRole.Member, DateTimeOffset.UtcNow);
            changed = true;
        }

        if (changed)
        {
            if (systemMessages is not null)
                await systemMessages.WriteAsync(
                    conversationId,
                    ownerId,
                    GroupSystemMessageKind.MemberAdded,
                    newUserId,
                    cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        var model = await conversations.GetDetailAsync(conversationId, ownerId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var response = ConversationSupport.ToDetail(model);
        if (changed)
        {
            await RealtimePublish.ToConversationAsync(
                realtimePublisher,
                realtimeAudience,
                RealtimeEventNames.ConversationUpdated,
                new ConversationUpdatedRealtimeEvent(conversationId, response),
                conversationId,
                null,
                cancellationToken);
        }
        return response;
    }
}
