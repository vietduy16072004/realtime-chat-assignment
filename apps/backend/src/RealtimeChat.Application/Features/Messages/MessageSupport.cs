using System.Buffers.Binary;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Application.Features.Messages;

internal static class MessageSupport
{
    public static Guid GetCurrentUserId(ICurrentUser currentUser)
    {
        if (!currentUser.IsAuthenticated || currentUser.UserId is null)
            throw new AuthenticationException("Authentication is required.");
        return currentUser.UserId.Value;
    }

    public static async Task<Conversation> RequireActiveConversationAsync(
        IConversationRepository conversations,
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken)
    {
        var conversation = await conversations.GetTrackedAsync(conversationId, cancellationToken)
            ?? throw new NotFoundException("Conversation was not found.");
        var membership = await conversations.GetMembershipTrackedAsync(
            conversationId, userId, cancellationToken);
        if (membership is null || !membership.IsActive)
            throw new ForbiddenException("Only active conversation members can access messages.");
        return conversation;
    }

    public static string NormalizeText(string? text)
    {
        try
        {
            return Message.NormalizeTextContent(text);
        }
        catch (DomainException exception)
        {
            throw new ValidationException(exception.Message);
        }
    }

    public static MessageResponse ToResponse(MessageReadModel model) =>
        new MessageResponse(
            model.Id,
            model.ConversationId,
            model.ClientMessageId,
            model.Type.ToString(),
            new MessageSenderResponse(model.SenderId, model.SenderUsername, model.SenderEmail)
            {
                IsAiAssistant = model.IsAiAssistant,
            },
            model.DeletedAt.HasValue ? null : model.Text,
            model.ReplyTo is null
                ? null
                : new ReplyMessagePreviewResponse(
                    model.ReplyTo.Id,
                    model.ReplyTo.SenderId,
                    model.ReplyTo.SenderUsername,
                    model.ReplyTo.IsDeleted ? null : model.ReplyTo.Text,
                    model.ReplyTo.IsDeleted)
                { Type = model.ReplyTo.Type.ToString() },
            model.CreatedAt,
            model.EditedAt,
            model.DeletedAt,
            model.DeletedAt.HasValue,
            new MessageReceiptSummaryResponse(
                model.RecipientCount, model.DeliveredCount, model.ReadCount))
        {
            Media = model.DeletedAt.HasValue || model.Media is null
                ? null
                : new MessageMediaResponse(
                    model.Media.Id,
                    model.Media.OriginalFileName,
                    model.Media.ContentType,
                    model.Media.SizeBytes,
                    model.Media.Width,
                    model.Media.Height,
                    $"/api/media/images/{model.Media.Id}/content")
                {
                    MediaOrigin = model.Media.Origin.ToString(),
                },
        };

    public static async Task<MessageResponse> GetResponseAsync(
        IMessageRepository messages,
        Guid messageId,
        CancellationToken cancellationToken)
    {
        var model = await messages.GetResponseAsync(messageId, cancellationToken)
            ?? throw new NotFoundException("Message was not found.");
        return ToResponse(model);
    }
}

internal static class MessageCursorCodec
{
    private const int CursorLength = 24;

    public static string Encode(MessageCursor cursor)
    {
        Span<byte> bytes = stackalloc byte[CursorLength];
        BinaryPrimitives.WriteInt64BigEndian(bytes, cursor.CreatedAt.UtcDateTime.Ticks);
        cursor.Id.TryWriteBytes(bytes[8..], bigEndian: true, out _);
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }

    public static MessageCursor Decode(string value)
    {
        try
        {
            var base64 = value.Replace('-', '+').Replace('_', '/');
            base64 = base64.PadRight(base64.Length + ((4 - base64.Length % 4) % 4), '=');
            var bytes = Convert.FromBase64String(base64);
            if (bytes.Length != CursorLength) throw new FormatException();
            var ticks = BinaryPrimitives.ReadInt64BigEndian(bytes.AsSpan(0, 8));
            var createdAt = new DateTimeOffset(ticks, TimeSpan.Zero);
            var id = new Guid(bytes.AsSpan(8, 16), bigEndian: true);
            if (id == Guid.Empty) throw new FormatException();
            return new MessageCursor(createdAt, id);
        }
        catch (Exception exception) when (exception is FormatException or ArgumentOutOfRangeException)
        {
            throw new ValidationException("Message cursor is invalid.");
        }
    }
}
