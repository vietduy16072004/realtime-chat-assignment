using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Features.Messages;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Application.Features.Integration;

internal static class IntegrationResponseMapper
{
    public static IntegrationConversationSummaryResponse ToSummary(IntegrationConversationReadModel model)
    {
        var last = model.LastMessage;
        return new(
            model.Id,
            model.Type.ToString(),
            model.Title,
            model.CreatedAt,
            model.LastMessageAt,
            model.ActiveMembers.Select(ToMember).ToArray(),
            model.ActiveMembers.Count)
        {
            LastMessagePreview = Preview(last),
            LastMessageType = last?.Type.ToString(),
            LastMessageIsAiGenerated = last?.IsAiGenerated == true,
        };
    }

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

    private static string? Preview(IntegrationLastMessageReadModel? message)
    {
        if (message is null) return null;
        if (message.IsDeleted) return "Message deleted";
        if (message.Type == RealtimeChat.Domain.Chat.MessageType.Image) return "Photo";
        var text = message.Text?.Trim();
        if (string.IsNullOrEmpty(text)) return message.Type.ToString();
        return text.Length <= 160 ? text : $"{text[..157]}...";
    }
}
