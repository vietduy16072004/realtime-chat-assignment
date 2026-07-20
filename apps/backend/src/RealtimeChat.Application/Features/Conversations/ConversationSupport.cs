using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Conversations;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Conversations;

internal static class ConversationSupport
{
    public static Guid GetCurrentUserId(ICurrentUser currentUser)
    {
        if (!currentUser.IsAuthenticated || currentUser.UserId is null)
            throw new AuthenticationException("Authentication is required.");
        return currentUser.UserId.Value;
    }

    public static Conversation CreateGroup(
        Guid id,
        string title,
        Guid createdByUserId,
        DateTimeOffset createdAt)
    {
        try
        {
            return new Conversation(id, ConversationType.Group, title, createdByUserId, createdAt);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
    }

    public static void UpdateGroupTitle(
        Conversation conversation,
        string title,
        DateTimeOffset updatedAt)
    {
        try
        {
            conversation.UpdateGroupTitle(title, updatedAt);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
    }

    public static ConversationDetailResponse ToDetail(ConversationReadModel model) =>
        new(
            model.Id,
            model.Type.ToString(),
            model.Title,
            model.CreatedAt,
            model.LastMessageAt,
            model.CurrentUserRole.ToString(),
            model.ActiveMembers.Select(ToMember).ToArray());

    public static ConversationSummaryResponse ToSummary(ConversationReadModel model) =>
        new(
            model.Id,
            model.Type.ToString(),
            model.Title,
            model.CreatedAt,
            model.LastMessageAt,
            model.CurrentUserRole.ToString(),
            model.ActiveMembers.Select(ToMember).ToArray(),
            model.LastMessage is null
                ? null
                : new ConversationLastMessageResponse(
                    model.LastMessage.Id,
                    model.LastMessage.SenderId,
                    model.LastMessage.SenderUsername,
                    model.LastMessage.Type.ToString(),
                    model.LastMessage.IsDeleted ? null : model.LastMessage.Text,
                    model.LastMessage.CreatedAt,
                    model.LastMessage.IsDeleted)
                {
                    IsAiAssistant = model.LastMessage.IsAiAssistant,
                },
            model.UnreadCount);

    private static ConversationMemberResponse ToMember(ConversationMemberReadModel member) =>
        new(member.UserId, member.Username, member.Email, member.Role.ToString(), member.JoinedAt)
        {
            IsAiAssistant = member.IsAiAssistant,
        };
}

internal static class GroupAuthorization
{
    public static async Task<Conversation> RequireGroupAsync(
        IConversationRepository conversations,
        Guid conversationId,
        CancellationToken cancellationToken)
    {
        var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        if (conversation.Type != ConversationType.Group)
            throw new ValidationException("This operation is only valid for group conversations.");
        return conversation;
    }

    public static async Task<ConversationMember> RequireOwnerAsync(
        IConversationRepository conversations,
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var membership = await conversations.GetMembershipTrackedAsync(conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive || membership.Role != ConversationMemberRole.Owner)
            throw new ForbiddenException("Only the active group owner can perform this operation.");
        return membership;
    }
}
