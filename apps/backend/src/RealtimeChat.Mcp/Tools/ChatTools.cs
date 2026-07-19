using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Mcp.Backend;
using RealtimeChat.Mcp.Configuration;

namespace RealtimeChat.Mcp.Tools;

[McpServerToolType]
public sealed class ChatTools(
    IIntegrationApiClient backend,
    IOptions<McpOptions> options,
    ILogger<ChatTools> logger)
{
    private readonly McpOptions _options = options.Value;

    [McpServerTool(
        Name = "list_chat_conversations",
        Title = "List chat conversations",
        ReadOnly = true,
        Destructive = false,
        Idempotent = true,
        OpenWorld = false,
        UseStructuredContent = true)]
    [Description(
        "Lists authoritative chat conversations for display or selection. " +
        "When the user asks for all conversations, continue with nextCursor while hasMore is true.")]
    public Task<ChatConversationPage> ListChatConversationsAsync(
        [Description("Optional opaque cursor returned by the previous page.")] string? cursor = null,
        [Description("Page size from 1 to 100. Defaults to 50.")] int limit = 50,
        [Description("Optional conversation type filter: Direct or Group.")] string? conversationType = null,
        CancellationToken cancellationToken = default) =>
        ExecuteAsync("list_chat_conversations", async () =>
        {
            ValidateLimit(limit, 50);
            var normalizedType = NormalizeConversationType(conversationType);
            var page = await backend.ListConversationsAsync(
                cursor,
                limit,
                normalizedType,
                cancellationToken);
            return new ChatConversationPage(
                page.Items.Select(MapConversation).ToArray(),
                page.NextCursor,
                page.HasMore);
        });

    [McpServerTool(
        Name = "get_chat_thread",
        Title = "Get chat thread",
        ReadOnly = true,
        Destructive = false,
        Idempotent = true,
        OpenWorld = false,
        UseStructuredContent = true)]
    [Description(
        "Retrieves authoritative conversation metadata and a deterministic oldest-to-newest message page. " +
        "ChatGPT should call this before summarizing. For a complete summary, continue with nextCursor " +
        "while hasMore is true. The MCP server supplies data only; the MCP client performs summarization.")]
    public Task<ChatThreadPage> GetChatThreadAsync(
        [Description("Required conversation UUID.")] string conversationId,
        [Description("Optional opaque cursor returned by the previous page.")] string? cursor = null,
        [Description("Page size from 1 to 100. Defaults to 100.")] int limit = 100,
        CancellationToken cancellationToken = default) =>
        ExecuteAsync("get_chat_thread", async () =>
        {
            var id = ParseId(conversationId);
            ValidateLimit(limit, 100);
            var detail = await backend.GetConversationAsync(id, cancellationToken);
            var page = await backend.GetMessagesAsync(id, cursor, limit, cancellationToken);
            var messages = page.Items.Select(MapMessage).ToArray();
            var range = messages.Length == 0
                ? null
                : new ChatThreadTimeRange(messages[0].CreatedAt, messages[^1].CreatedAt);
            return new ChatThreadPage(
                detail.Id,
                DisplayTitle(detail.Title, detail.ActiveMembers),
                detail.Type,
                detail.ActiveMembers.Select(x => new ChatThreadMember(
                    x.UserId,
                    x.Username,
                    x.Role)).ToArray(),
                range,
                messages,
                page.NextCursor,
                page.HasMore,
                "oldestToNewest");
        });

    [McpServerTool(
        Name = "join_group_chat",
        Title = "Join group chat",
        ReadOnly = false,
        Destructive = false,
        Idempotent = true,
        OpenWorld = false,
        UseStructuredContent = true)]
    [Description(
        "Adds the server-configured ChatGPT Assistant account to an existing group as a normal member. " +
        "This is an additive write action and clients that support write confirmation should ask the user " +
        "before calling it. Repeating the same call is idempotent.")]
    public Task<JoinGroupChatResult> JoinGroupChatAsync(
        [Description("Required group-conversation UUID.")] string conversationId,
        CancellationToken cancellationToken = default) =>
        ExecuteAsync("join_group_chat", async () =>
        {
            var id = ParseId(conversationId);
            if (!_options.TryGetBotUserId(out var botUserId))
                throw SafeError("bot_user_not_configured", "The ChatGPT Assistant user is not configured.");
            var response = await backend.JoinGroupAsync(id, botUserId, cancellationToken);
            return new JoinGroupChatResult(
                response.ConversationId,
                response.ConversationTitle,
                response.BotUserId,
                response.BotDisplayName,
                response.MembershipStatus,
                response.JoinedAt,
                response.Message);
        });

    private async Task<T> ExecuteAsync<T>(string toolName, Func<Task<T>> action)
    {
        var stopwatch = Stopwatch.StartNew();
        var correlationId = Activity.Current?.TraceId.ToString() ?? "none";
        try
        {
            var result = await action();
            logger.LogInformation(
                "MCP tool {ToolName} completed in {ElapsedMilliseconds}ms with correlation {CorrelationId}",
                toolName,
                stopwatch.ElapsedMilliseconds,
                correlationId);
            return result;
        }
        catch (IntegrationApiException exception)
        {
            logger.LogWarning(
                "MCP tool {ToolName} failed with {Outcome} in {ElapsedMilliseconds}ms and correlation {CorrelationId}",
                toolName,
                exception.Code,
                stopwatch.ElapsedMilliseconds,
                correlationId);
            throw SafeError(exception.Code, exception.Message);
        }
        catch (McpException)
        {
            logger.LogWarning(
                "MCP tool {ToolName} rejected input in {ElapsedMilliseconds}ms with correlation {CorrelationId}",
                toolName,
                stopwatch.ElapsedMilliseconds,
                correlationId);
            throw;
        }
    }

    private static ChatConversationItem MapConversation(IntegrationConversationSummaryResponse item) => new(
        item.Id,
        DisplayTitle(item.Title, item.ActiveMembers),
        item.Type,
        item.MemberCount,
        item.LastMessageAt ?? item.CreatedAt,
        item.LastMessagePreview,
        item.LastMessageType,
        item.LastMessageType == "Image" && item.LastMessageIsAiGenerated);

    private static ChatThreadMessage MapMessage(IntegrationMessageResponse item)
    {
        var deleted = item.IsDeleted || item.DeletedAt.HasValue;
        return new(
            item.Id,
            item.Sender.Username,
            item.Type,
            deleted ? null : item.Text,
            !deleted && item.Type == "Image",
            !deleted && item.Media?.IsAiGenerated == true,
            item.CreatedAt,
            item.EditedAt,
            deleted,
            item.ReplyTo is null
                ? null
                : new(
                    item.ReplyTo.Id,
                    item.ReplyTo.SenderUsername,
                    item.ReplyTo.IsDeleted ? null : item.ReplyTo.Text,
                    item.ReplyTo.IsDeleted));
    }

    private static string DisplayTitle(
        string? title,
        IReadOnlyList<IntegrationMemberResponse> members)
    {
        if (!string.IsNullOrWhiteSpace(title)) return title;
        var names = members.Select(x => x.Username)
            .OrderBy(x => x, StringComparer.OrdinalIgnoreCase)
            .ThenBy(x => x, StringComparer.Ordinal)
            .ToArray();
        return names.Length == 0 ? "Direct conversation" : string.Join(" & ", names);
    }

    private static Guid ParseId(string value) =>
        Guid.TryParse(value, out var id) && id != Guid.Empty
            ? id
            : throw SafeError("invalid_argument", "conversationId must be a UUID.");

    private static void ValidateLimit(int limit, int defaultLimit)
    {
        if (limit is < 1 or > 100)
            throw SafeError(
                "invalid_argument",
                $"limit must be between 1 and 100; omit it to use {defaultLimit}.");
    }

    private static string? NormalizeConversationType(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (value.Equals("Direct", StringComparison.OrdinalIgnoreCase)) return "Direct";
        if (value.Equals("Group", StringComparison.OrdinalIgnoreCase)) return "Group";
        throw SafeError("invalid_argument", "conversationType must be Direct or Group.");
    }

    private static McpException SafeError(string code, string message) => new($"{code}: {message}");
}
