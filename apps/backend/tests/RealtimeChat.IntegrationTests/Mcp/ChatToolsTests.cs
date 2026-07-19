using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Contracts.Messages;
using RealtimeChat.Mcp.Backend;
using RealtimeChat.Mcp.Configuration;
using RealtimeChat.Mcp.Tools;

namespace RealtimeChat.IntegrationTests.Mcp;

public sealed class ChatToolsTests
{
    [Fact]
    public async Task ListMapsPaginationFilterPreviewAndDeterministicDirectTitle()
    {
        var id = Guid.NewGuid();
        var backend = new FakeIntegrationApiClient
        {
            Conversations = new([
                new IntegrationConversationSummaryResponse(
                    id,
                    "Direct",
                    null,
                    DateTimeOffset.Parse("2026-07-20T01:00:00Z"),
                    DateTimeOffset.Parse("2026-07-20T02:00:00Z"),
                    [Member("zoe"), Member("Alice")],
                    2)
                {
                    LastMessagePreview = "Photo",
                    LastMessageType = "Image",
                    LastMessageIsAiGenerated = true,
                },
            ], "opaque-next", true),
        };
        var tools = CreateTools(backend);

        var result = await tools.ListChatConversationsAsync(
            "opaque-current", 25, "group", CancellationToken.None);

        var item = Assert.Single(result.Conversations);
        Assert.Equal(id, item.ConversationId);
        Assert.Equal("Alice & zoe", item.Title);
        Assert.True(item.LastImageIsAiGenerated);
        Assert.Equal("opaque-next", result.NextCursor);
        Assert.True(result.HasMore);
        Assert.Equal("Group", backend.ReceivedConversationType);
        Assert.Equal(25, backend.ReceivedLimit);
    }

    [Fact]
    public async Task ListSupportsEmptyResultsAndRejectsInvalidInputs()
    {
        var tools = CreateTools(new FakeIntegrationApiClient());
        var result = await tools.ListChatConversationsAsync();
        Assert.Empty(result.Conversations);
        Assert.False(result.HasMore);
        await Assert.ThrowsAsync<McpException>(() => tools.ListChatConversationsAsync(limit: 101));
        await Assert.ThrowsAsync<McpException>(() =>
            tools.ListChatConversationsAsync(conversationType: "Channel"));
    }

    [Fact]
    public async Task ThreadMapsTextSystemImageAiAndDeletedMessagesWithoutMediaUrlOrRemovedContent()
    {
        var conversationId = Guid.NewGuid();
        var now = DateTimeOffset.Parse("2026-07-20T01:00:00Z");
        var backend = new FakeIntegrationApiClient
        {
            Conversation = new(
                conversationId,
                "Group",
                "MCP Team",
                now,
                now.AddMinutes(3),
                [Member("alice")],
                1),
            Messages = new([
                Message(conversationId, "Text", "hello", now),
                Message(conversationId, "System", "alice renamed the group.", now.AddMinutes(1)),
                Message(conversationId, "Image", "caption", now.AddMinutes(2), ai: true),
                Message(conversationId, "Text", "removed secret", now.AddMinutes(3), deleted: true),
            ], "next-thread", true),
        };

        var result = await CreateTools(backend).GetChatThreadAsync(
            conversationId.ToString(), "cursor", 4, CancellationToken.None);

        Assert.Equal("oldestToNewest", result.MessageOrder);
        Assert.Equal(now, result.PageTimeRange?.From);
        Assert.Equal(now.AddMinutes(3), result.PageTimeRange?.To);
        Assert.Equal(4, result.Messages.Count);
        Assert.Equal("alice renamed the group.", result.Messages[1].Text);
        Assert.True(result.Messages[2].HasImage);
        Assert.True(result.Messages[2].IsAiGenerated);
        Assert.True(result.Messages[3].IsDeleted);
        Assert.Null(result.Messages[3].Text);
        var json = JsonSerializer.Serialize(result);
        Assert.DoesNotContain("/api/media/", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("removed secret", json, StringComparison.Ordinal);
        Assert.DoesNotContain("example.test", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task JoinUsesOnlyConfiguredBotAndMapsJoinedOrAlreadyMember()
    {
        var botId = Guid.NewGuid();
        var conversationId = Guid.NewGuid();
        var backend = new FakeIntegrationApiClient
        {
            JoinResult = new(
                conversationId,
                "MCP Team",
                botId,
                "ChatGPT Assistant",
                "joined",
                DateTimeOffset.UtcNow,
                "ChatGPT Assistant joined the group."),
        };
        var tools = CreateTools(backend, botId);
        var joined = await tools.JoinGroupChatAsync(conversationId.ToString());
        Assert.Equal("joined", joined.MembershipStatus);
        Assert.Equal(botId, backend.ReceivedBotUserId);

        backend.JoinResult = backend.JoinResult with { MembershipStatus = "alreadyMember" };
        var repeated = await tools.JoinGroupChatAsync(conversationId.ToString());
        Assert.Equal("alreadyMember", repeated.MembershipStatus);
    }

    [Fact]
    public async Task ToolsReturnStableSafeErrorsWithoutBackendBodiesOrSecrets()
    {
        var withoutBot = CreateTools(new FakeIntegrationApiClient(), configureBot: false);
        var botError = await Assert.ThrowsAsync<McpException>(() =>
            withoutBot.JoinGroupChatAsync(Guid.NewGuid().ToString()));
        Assert.Contains("bot_user_not_configured", botError.Message);

        var backend = new FakeIntegrationApiClient
        {
            Failure = new IntegrationApiException(
                "integration_api_unauthorized",
                "The Backend Integration API rejected the server credentials."),
        };
        var error = await Assert.ThrowsAsync<McpException>(() =>
            CreateTools(backend).ListChatConversationsAsync());
        Assert.Contains("integration_api_unauthorized", error.Message);
        Assert.DoesNotContain("X-Integration-Key", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    private static ChatTools CreateTools(
        FakeIntegrationApiClient backend,
        Guid? botId = null,
        bool configureBot = true) => new(
        backend,
        Options.Create(new McpOptions
        {
            BackendBaseUrl = "http://backend.test",
            IntegrationKey = "test-only-integration-key",
            ChatGptBotUserId = configureBot ? (botId ?? Guid.NewGuid()).ToString() : string.Empty,
            Authentication = new() { Enabled = true, AccessToken = "test-only-access-token" },
        }),
        NullLogger<ChatTools>.Instance);

    private static IntegrationMemberResponse Member(string username) => new(
        Guid.NewGuid(), username, $"{username}@example.test", "Member", DateTimeOffset.UtcNow);

    private static IntegrationMessageResponse Message(
        Guid conversationId,
        string type,
        string text,
        DateTimeOffset createdAt,
        bool ai = false,
        bool deleted = false) => new(
            Guid.NewGuid(),
            conversationId,
            type,
            new(Guid.NewGuid(), "alice", "alice@example.test"),
            deleted ? null : text,
            type == "Image" && !deleted
                ? new MessageMediaResponse(
                    Guid.NewGuid(), "image.png", "image/png", 10, 1, 1, "/api/media/private")
                { MediaOrigin = ai ? "AiGenerated" : "UserUpload" }
                : null,
            null,
            createdAt,
            null,
            deleted ? createdAt.AddSeconds(1) : null,
            deleted);
}
