using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Features.Messages;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Application.Features.Integration;

internal static class IntegrationResponseMapper
{
    public static IntegrationConversationSummaryResponse ToSummary(IntegrationConversationReadModel model) => new(
        model.Id,
        model.Type.ToString(),
        model.Title,
        model.CreatedAt,
        model.LastMessageAt,
        model.ActiveMembers.Select(ToMember).ToArray(),
        model.ActiveMembers.Count);

    public static IntegrationConversationDetailResponse ToDetail(IntegrationConversationReadModel model) => new(
        model.Id,
        model.Type.ToString(),
        model.Title,
        model.CreatedAt,
        model.LastMessageAt,
        model.ActiveMembers.Select(ToMember).ToArray(),
        model.ActiveMembers.Count);

    public static IntegrationMessageResponse ToMessage(IntegrationMessageReadModel model, bool includeConversation)
    {
        var message = MessageSupport.ToResponse(model.Message);
        return new IntegrationMessageResponse(
            message.Id,
            message.ConversationId,
            message.Type,
            message.Sender,
            message.Text,
            message.Media,
            message.ReplyTo,
            message.CreatedAt,
            message.EditedAt,
            message.DeletedAt,
            message.IsDeleted)
        {
            Conversation = includeConversation
                ? new(model.Message.ConversationId, model.ConversationType.ToString(), model.ConversationTitle)
                : null,
        };
    }

    private static IntegrationMemberResponse ToMember(ConversationMemberReadModel member) => new(
        member.UserId,
        member.Username,
        member.Email,
        member.Role.ToString(),
        member.JoinedAt);
}
