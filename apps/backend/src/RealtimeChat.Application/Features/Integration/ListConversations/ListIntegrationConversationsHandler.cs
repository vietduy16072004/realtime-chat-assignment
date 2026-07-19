using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Features.Integration.ListConversations;

public sealed class ListIntegrationConversationsHandler(IIntegrationRepository repository)
{
    public async Task<IntegrationConversationPageResponse> HandleAsync(
        string? cursor,
        int limit,
        DateTimeOffset? updatedSince,
        string? conversationType,
        CancellationToken cancellationToken)
    {
        if (limit is < 1 or > 200) throw new ValidationException("Limit must be between 1 and 200.");
        if (updatedSince.HasValue && updatedSince.Value.Offset != TimeSpan.Zero)
            throw new ValidationException("updatedSince must be a UTC timestamp.");
        var decoded = string.IsNullOrWhiteSpace(cursor)
            ? null
            : IntegrationCursorCodec.DecodeConversation(cursor);
        var type = ParseConversationType(conversationType);
        var page = await repository.ListConversationsAsync(
            decoded, limit, updatedSince, type, cancellationToken);
        var items = page.Items.Select(IntegrationResponseMapper.ToSummary).ToArray();
        var next = page.HasMore && items.Length > 0
            ? IntegrationCursorCodec.Encode(new IntegrationConversationCursor(
                page.Items[^1].LastMessageAt, page.Items[^1].CreatedAt, page.Items[^1].Id))
            : null;
        return new(items, next, page.HasMore);
    }

    private static ConversationType? ParseConversationType(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return Enum.TryParse<ConversationType>(value, ignoreCase: true, out var parsed)
            && parsed is ConversationType.Direct or ConversationType.Group
            ? parsed
            : throw new ValidationException("conversationType must be Direct or Group.");
    }
}
