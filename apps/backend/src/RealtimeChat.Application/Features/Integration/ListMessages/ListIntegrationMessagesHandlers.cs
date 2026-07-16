using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Application.Features.Integration.ListMessages;

public sealed class ListIntegrationConversationMessagesHandler(IIntegrationRepository repository)
{
    public async Task<IntegrationMessagePageResponse> HandleAsync(
        Guid conversationId,
        string? cursor,
        int limit,
        DateTimeOffset? from,
        DateTimeOffset? to,
        CancellationToken cancellationToken)
    {
        if (limit is < 1 or > 500) throw new ValidationException("Limit must be between 1 and 500.");
        if (await repository.GetConversationAsync(conversationId, cancellationToken) is null)
            throw new NotFoundException("Conversation was not found.");
        var normalizedFrom = from?.ToUniversalTime();
        var normalizedTo = to?.ToUniversalTime();
        if (normalizedFrom > normalizedTo) throw new ValidationException("from must not exceed to.");
        var decoded = Decode(cursor);
        var page = await repository.ListConversationMessagesAsync(
            conversationId, decoded, limit, normalizedFrom, normalizedTo, cancellationToken);
        return Map(page, includeConversation: false);
    }

    private static IntegrationMessageCursor? Decode(string? cursor) =>
        string.IsNullOrWhiteSpace(cursor) ? null : IntegrationCursorCodec.DecodeMessage(cursor);

    internal static IntegrationMessagePageResponse Map(
        IntegrationMessagePageReadModel page, bool includeConversation)
    {
        var items = page.Items.Select(x => IntegrationResponseMapper.ToMessage(x, includeConversation)).ToArray();
        var next = page.HasMore && page.Items.Count > 0
            ? IntegrationCursorCodec.Encode(new IntegrationMessageCursor(
                page.Items[^1].Message.CreatedAt, page.Items[^1].Message.Id))
            : null;
        return new(items, next, page.HasMore);
    }
}

public sealed class ListIntegrationSystemMessagesHandler(IIntegrationRepository repository)
{
    public async Task<IntegrationMessagePageResponse> HandleAsync(
        DateTimeOffset? from,
        DateTimeOffset? to,
        string? cursor,
        int limit,
        CancellationToken cancellationToken)
    {
        if (!from.HasValue) throw new ValidationException("from is required.");
        if (limit is < 1 or > 500) throw new ValidationException("Limit must be between 1 and 500.");
        var normalizedFrom = from.Value.ToUniversalTime();
        var normalizedTo = (to ?? DateTimeOffset.UtcNow).ToUniversalTime();
        if (normalizedFrom > normalizedTo) throw new ValidationException("from must not exceed to.");
        if (normalizedTo - normalizedFrom > TimeSpan.FromDays(31))
            throw new ValidationException("Message range cannot exceed 31 days.");
        var decoded = string.IsNullOrWhiteSpace(cursor)
            ? null
            : IntegrationCursorCodec.DecodeMessage(cursor);
        var page = await repository.ListMessagesAsync(
            decoded, limit, normalizedFrom, normalizedTo, cancellationToken);
        return ListIntegrationConversationMessagesHandler.Map(page, includeConversation: true);
    }
}
