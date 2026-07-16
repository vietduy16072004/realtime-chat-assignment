using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Application.Features.Integration.ListConversations;

public sealed class ListIntegrationConversationsHandler(IIntegrationRepository repository)
{
    public async Task<IntegrationConversationPageResponse> HandleAsync(
        string? cursor, int limit, DateTimeOffset? updatedSince, CancellationToken cancellationToken)
    {
        if (limit is < 1 or > 200) throw new ValidationException("Limit must be between 1 and 200.");
        if (updatedSince.HasValue && updatedSince.Value.Offset != TimeSpan.Zero)
            throw new ValidationException("updatedSince must be a UTC timestamp.");
        var decoded = string.IsNullOrWhiteSpace(cursor)
            ? null
            : IntegrationCursorCodec.DecodeConversation(cursor);
        var page = await repository.ListConversationsAsync(
            decoded, limit, updatedSince, cancellationToken);
        var items = page.Items.Select(IntegrationResponseMapper.ToSummary).ToArray();
        var next = page.HasMore && items.Length > 0
            ? IntegrationCursorCodec.Encode(new IntegrationConversationCursor(
                page.Items[^1].LastMessageAt, page.Items[^1].CreatedAt, page.Items[^1].Id))
            : null;
        return new(items, next, page.HasMore);
    }
}
