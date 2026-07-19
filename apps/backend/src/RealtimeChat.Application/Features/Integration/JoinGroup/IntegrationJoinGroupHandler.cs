using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Conversations;
using RealtimeChat.Application.Features.Conversations.GroupSystemMessages;
using RealtimeChat.Application.Features.Messages;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Integration.JoinGroup;

public sealed class IntegrationJoinGroupHandler(
    IUserRepository users,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null,
    IRealtimeAudienceRepository? realtimeAudience = null,
    GroupSystemMessageWriter? systemMessages = null,
    IMessageRepository? messages = null)
{
    public async Task<IntegrationJoinGroupResponse> HandleAsync(
        Guid conversationId, Guid actorUserId, CancellationToken cancellationToken)
    {
        if (actorUserId == Guid.Empty) throw new ValidationException("Actor user id is required.");
        var actor = await users.GetByIdAsync(actorUserId, cancellationToken)
            ?? throw new IntegrationOperationException(
                "bot_user_not_found",
                "The configured bot user was not found.",
                IntegrationOperationFailureKind.NotFound);
        if (actor.Status != UserStatus.Active) throw new ValidationException("Actor user is not active.");
        var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
            ?? throw new IntegrationOperationException(
                "conversation_not_found",
                "Conversation was not found.",
                IntegrationOperationFailureKind.NotFound);
        if (conversation.Type != ConversationType.Group)
            throw new IntegrationOperationException(
                "direct_conversation_cannot_be_joined",
                "Direct conversations cannot be joined.",
                IntegrationOperationFailureKind.InvalidArgument);

        var membership = await conversations.GetMembershipTrackedAsync(
            conversationId, actorUserId, cancellationToken);
        var changed = false;
        if (membership is null)
        {
            await conversations.AddAsync(conversation, [new(
                conversationId, actorUserId, ConversationMemberRole.Member, DateTimeOffset.UtcNow)],
                cancellationToken);
            changed = true;
        }
        else if (!membership.IsActive)
        {
            membership.Rejoin(ConversationMemberRole.Member, DateTimeOffset.UtcNow);
            changed = true;
        }

        Message? systemMessage = null;
        if (changed)
        {
            if (systemMessages is not null)
                systemMessage = await systemMessages.WriteAsync(
                    conversationId,
                    actorUserId,
                    GroupSystemMessageKind.MemberJoined,
                    null,
                    cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        var model = await conversations.GetDetailAsync(conversationId, actorUserId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var detail = ConversationSupport.ToDetail(model);
        if (changed)
        {
            await RealtimePublish.BestEffortAsync(async () =>
            {
                await RealtimePublish.ToConversationAsync(
                    realtimePublisher,
                    realtimeAudience,
                    RealtimeEventNames.ConversationUpdated,
                    new ConversationUpdatedRealtimeEvent(conversationId, detail),
                    conversationId,
                    null,
                    cancellationToken);
                if (systemMessage is not null && messages is not null)
                {
                    var persisted = await messages.GetResponseAsync(systemMessage.Id, cancellationToken);
                    if (persisted is not null)
                        await RealtimePublish.ToConversationAsync(
                            realtimePublisher,
                            realtimeAudience,
                            RealtimeEventNames.MessageCreated,
                            new MessageCreatedRealtimeEvent(
                                conversationId,
                                MessageSupport.ToResponse(persisted)),
                            conversationId,
                            null,
                            cancellationToken);
                }
            });
        }

        return new(
            detail.Id,
            detail.Title ?? "Group conversation",
            actor.Id,
            actor.Username,
            changed ? "joined" : "alreadyMember",
            detail.ActiveMembers.SingleOrDefault(x => x.UserId == actor.Id)?.JoinedAt,
            changed
                ? $"{actor.Username} joined the group."
                : $"{actor.Username} is already a group member.");
    }
}
