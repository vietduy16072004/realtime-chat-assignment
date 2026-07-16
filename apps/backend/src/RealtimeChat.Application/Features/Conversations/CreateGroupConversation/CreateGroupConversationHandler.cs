using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Conversations.CreateGroupConversation;

public sealed class CreateGroupConversationHandler(
    ICurrentUser currentUser,
    IUserRepository users,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null)
{
    public async Task<ConversationDetailResponse> HandleAsync(
        CreateGroupConversationCommand command,
        CancellationToken cancellationToken)
    {
        var creatorId = ConversationSupport.GetCurrentUserId(currentUser);
        var memberIds = (command.MemberUserIds ?? [])
            .Where(x => x != creatorId)
            .Distinct()
            .ToArray();
        if (memberIds.Length == 0)
            throw new ValidationException("A group requires at least one member besides the creator.");
        if (memberIds.Any(x => x == Guid.Empty))
            throw new ValidationException("Group member ids must be valid.");

        var usersFound = await users.GetActiveByIdsAsync(memberIds, cancellationToken);
        if (usersFound.Count != memberIds.Length || usersFound.Any(x => x.Status != UserStatus.Active))
            throw new NotFoundException("One or more group members were not found or are inactive.");

        var now = DateTimeOffset.UtcNow;
        var conversation = ConversationSupport.CreateGroup(
            Guid.NewGuid(), command.Title, creatorId, now);
        var memberships = new List<ConversationMember>
        {
            new(conversation.Id, creatorId, ConversationMemberRole.Owner, now),
        };
        memberships.AddRange(memberIds.Select(id =>
            new ConversationMember(conversation.Id, id, ConversationMemberRole.Member, now)));

        await conversations.AddAsync(conversation, memberships, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        var model = await conversations.GetDetailAsync(conversation.Id, creatorId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var response = ConversationSupport.ToDetail(model);
        await RealtimePublish.ToUsersAsync(
            realtimePublisher,
            RealtimeEventNames.ConversationCreated,
            new ConversationCreatedRealtimeEvent(conversation.Id, response),
            memberships.Select(x => x.UserId).ToArray(),
            conversation.Id,
            cancellationToken);
        return response;
    }
}
