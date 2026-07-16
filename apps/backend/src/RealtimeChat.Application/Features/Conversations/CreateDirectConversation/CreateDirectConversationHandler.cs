using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Application.Features.Realtime;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Contracts.Realtime;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Conversations.CreateDirectConversation;

public sealed class CreateDirectConversationHandler(
    ICurrentUser currentUser,
    IUserRepository users,
    IConversationRepository conversations,
    IUnitOfWork unitOfWork,
    IRealtimeEventPublisher? realtimePublisher = null)
{
    public async Task<CreateDirectConversationResponse> HandleAsync(
        CreateDirectConversationCommand command,
        CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        if (command.OtherUserId == Guid.Empty || command.OtherUserId == userId)
            throw new ValidationException("A different target user is required.");

        var target = await users.GetByIdAsync(command.OtherUserId, cancellationToken);
        if (target is null) throw new NotFoundException("Target user was not found.");
        if (target.Status != UserStatus.Active) throw new ValidationException("Target user is not active.");

        var directKey = Conversation.CreateDirectKey(userId, target.Id);
        var existing = await conversations.GetDirectByKeyAsync(directKey, cancellationToken);
        if (existing is not null)
            return new CreateDirectConversationResponse(
                await GetDetail(existing.Id, userId, cancellationToken), false);

        var now = DateTimeOffset.UtcNow;
        var conversation = Conversation.CreateDirect(Guid.NewGuid(), userId, target.Id, userId, now);
        var members = new[]
        {
            new ConversationMember(conversation.Id, userId, ConversationMemberRole.Member, now),
            new ConversationMember(conversation.Id, target.Id, ConversationMemberRole.Member, now),
        };

        await conversations.AddAsync(conversation, members, cancellationToken);
        try
        {
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (DirectConversationRaceException)
        {
            existing = await conversations.GetDirectByKeyAsync(directKey, cancellationToken)
                ?? throw new ConflictException("Direct conversation creation conflicted.");
            return new CreateDirectConversationResponse(
                await GetDetail(existing.Id, userId, cancellationToken), false);
        }

        var response = await GetDetail(conversation.Id, userId, cancellationToken);
        await RealtimePublish.ToUsersAsync(
            realtimePublisher,
            RealtimeEventNames.ConversationCreated,
            new ConversationCreatedRealtimeEvent(conversation.Id, response),
            new[] { userId, target.Id },
            conversation.Id,
            cancellationToken);
        return new CreateDirectConversationResponse(response, true);
    }

    private async Task<ConversationDetailResponse> GetDetail(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var model = await conversations.GetDetailAsync(conversationId, userId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        return ConversationSupport.ToDetail(model);
    }
}
