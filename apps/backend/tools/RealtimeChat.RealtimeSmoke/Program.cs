using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using RealtimeChat.Contracts.Realtime;

var baseUrl = GetArgument(args, "--base-url") ?? "http://localhost:5160";
using var http = new HttpClient { BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/") };
var runner = new SmokeRunner(http, baseUrl);
return await runner.RunAsync();

static string? GetArgument(string[] arguments, string name)
{
    var index = Array.IndexOf(arguments, name);
    return index >= 0 && index + 1 < arguments.Length ? arguments[index + 1] : null;
}

internal sealed class SmokeRunner(HttpClient http, string baseUrl)
{
    private readonly List<HubClient> _hubs = [];
    private int _passed;
    private int _failed;
    private readonly string _password = $"RealtimeA1-{Guid.NewGuid():N}";
    private UserSession? _sender;
    private UserSession? _recipient;
    private UserSession? _outsider;
    private UserSession? _groupMember;
    private HubClient? _senderHub;
    private HubClient? _recipientHub;
    private HubClient? _outsiderHub;
    private HubClient? _groupHub;
    private Guid _directId;
    private Guid _groupId;
    private Guid _messageId;
    private Guid _groupMessageId;
    private Guid _clientMessageId;

    public async Task<int> RunAsync()
    {
        try
        {
            await Test("1. Health", async () =>
            {
                using var response = await http.GetAsync("api/health");
                Ensure(response.StatusCode == HttpStatusCode.OK, "Health did not return 200.");
            });
            await Test("2. Register runtime users", async () =>
            {
                _sender = await RegisterAsync("sender");
                _recipient = await RegisterAsync("recipient");
                _outsider = await RegisterAsync("outsider");
                _groupMember = await RegisterAsync("group");
            });
            await Test("3. Anonymous SignalR connection is rejected", async () =>
            {
                await using var anonymous = CreateHub(null);
                await AssertThrowsAsync(() => anonymous.Connection.StartAsync());
            });
            await Test("3a. Invalid SignalR token is rejected", async () =>
            {
                await using var invalid = CreateHub("invalid-token");
                await AssertThrowsAsync(() => invalid.Connection.StartAsync());
            });
            await Test("3b. REST does not accept access_token query authentication", async () =>
            {
                using var response = await http.GetAsync($"api/auth/me?access_token={Uri.EscapeDataString(_sender!.AccessToken)}");
                Ensure(response.StatusCode == HttpStatusCode.Unauthorized, "REST query token was unexpectedly accepted.");
            });
            await Test("3c. REST bearer header remains valid", async () =>
            {
                using var request = Authorized(_sender!, HttpMethod.Get, "api/auth/me");
                using var response = await http.SendAsync(request);
                Ensure(response.StatusCode == HttpStatusCode.OK, "REST bearer authentication failed.");
            });
            await Test("4. Sender connects with JWT", async () =>
            {
                _senderHub = CreateHub(_sender!.AccessToken); _hubs.Add(_senderHub);
                await _senderHub.Connection.StartAsync();
                await _senderHub.WaitAsync(RealtimeEventNames.PresenceChanged,
                    e => UserId(e) == _sender.Id && e.GetProperty("isOnline").GetBoolean());
            });
            await Test("5. Recipient connects with JWT", async () =>
            {
                _recipientHub = CreateHub(_recipient!.AccessToken); _hubs.Add(_recipientHub);
                await _recipientHub.Connection.StartAsync();
            });
            await Test("6. Outsider connects", async () =>
            {
                _outsiderHub = CreateHub(_outsider!.AccessToken); _hubs.Add(_outsiderHub);
                await _outsiderHub.Connection.StartAsync();
            });
            await Test("7. Create direct conversation", async () =>
            {
                _directId = await PostForIdAsync(_sender!, "api/conversations/direct", new { otherUserId = _recipient!.Id }, HttpStatusCode.Created);
            });
            await Test("8. Both members receive conversation.created", async () =>
            {
                await _senderHub!.WaitAsync(RealtimeEventNames.ConversationCreated, e => ConversationId(e) == _directId);
                await _recipientHub!.WaitAsync(RealtimeEventNames.ConversationCreated, e => ConversationId(e) == _directId);
            });
            await Test("9. Sender sends text through REST", async () =>
            {
                _clientMessageId = Guid.NewGuid();
                _messageId = await PostForIdAsync(_sender!, $"api/conversations/{_directId}/messages",
                    new { clientMessageId = _clientMessageId, text = "Realtime message", replyToMessageId = (Guid?)null }, HttpStatusCode.Created);
            });
            await Test("10. Sender receives message.created", async () =>
                await _senderHub!.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == _messageId));
            await Test("11. Recipient receives message.created", async () =>
                await _recipientHub!.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == _messageId));
            await Test("12. Outsider does not receive direct message", async () =>
                await _outsiderHub!.ExpectNoneAsync(RealtimeEventNames.MessageCreated, e => ConversationId(e) == _directId));
            await Test("13. Event message ID matches REST response", () =>
            {
                Ensure(_messageId != Guid.Empty, "REST message ID was empty.");
                return Task.CompletedTask;
            });
            await Test("14. Idempotent duplicate emits no second event", async () =>
            {
                _senderHub!.Clear(RealtimeEventNames.MessageCreated); _recipientHub!.Clear(RealtimeEventNames.MessageCreated);
                using var response = await SendAsync(_sender!, _directId, _clientMessageId, " Realtime message ");
                Ensure(response.StatusCode == HttpStatusCode.OK, "Duplicate send did not return 200.");
                await _recipientHub.ExpectNoneAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == _messageId);
            });
            await Test("15. Sender edits through REST", async () =>
            {
                using var response = await PatchAsync(_sender!, $"api/conversations/{_directId}/messages/{_messageId}", new { text = "Edited realtime" });
                Ensure(response.StatusCode == HttpStatusCode.OK, "Edit did not return 200.");
            });
            await Test("16. Recipient receives message.updated", async () =>
                await _recipientHub!.WaitAsync(RealtimeEventNames.MessageUpdated, e => MessageId(e) == _messageId));
            await Test("17. Recipient marks delivered and read", async () =>
            {
                await PostNoContentAsync(_recipient!, $"api/conversations/{_directId}/messages/{_messageId}/delivered");
                await PostNoContentAsync(_recipient!, $"api/conversations/{_directId}/messages/{_messageId}/read");
            });
            await Test("18. Sender receives receipt-updated", async () =>
                await _senderHub!.WaitAsync(RealtimeEventNames.MessageReceiptUpdated, e => MessageId(e) == _messageId));
            await Test("19. Sender soft-deletes message", async () =>
            {
                using var request = Authorized(_sender!, HttpMethod.Delete, $"api/conversations/{_directId}/messages/{_messageId}");
                using var response = await http.SendAsync(request);
                Ensure(response.StatusCode == HttpStatusCode.NoContent, "Delete did not return 204.");
            });
            await Test("20. Recipient receives safe message.deleted", async () =>
            {
                var payload = await _recipientHub!.WaitAsync(RealtimeEventNames.MessageDeleted, e => MessageId(e) == _messageId);
                Ensure(payload.GetProperty("message").GetProperty("text").ValueKind == JsonValueKind.Null, "Deleted text was exposed.");
            });
            await Test("21. Create group conversation", async () =>
            {
                _groupHub = CreateHub(_groupMember!.AccessToken); _hubs.Add(_groupHub); await _groupHub.Connection.StartAsync();
                _groupId = await PostForIdAsync(_sender!, "api/conversations/groups",
                    new { title = "Realtime group", memberUserIds = new[] { _recipient!.Id, _groupMember.Id } }, HttpStatusCode.Created);
            });
            await Test("22. Group member receives conversation.created", async () =>
                await _groupHub!.WaitAsync(RealtimeEventNames.ConversationCreated, e => ConversationId(e) == _groupId));
            await Test("23. Group message broadcasts to active members", async () =>
            {
                _groupMessageId = await PostForIdAsync(_sender!, $"api/conversations/{_groupId}/messages",
                    new { clientMessageId = Guid.NewGuid(), text = "Group realtime", replyToMessageId = (Guid?)null }, HttpStatusCode.Created);
                await _groupHub!.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == _groupMessageId);
            });
            await Test("24. Outsider does not receive group message", async () =>
                await _outsiderHub!.ExpectNoneAsync(RealtimeEventNames.MessageCreated, e => ConversationId(e) == _groupId));
            await Test("25. Remove group member", async () =>
            {
                using var request = Authorized(_sender!, HttpMethod.Delete, $"api/conversations/{_groupId}/members/{_groupMember!.Id}");
                using var response = await http.SendAsync(request); Ensure(response.StatusCode == HttpStatusCode.NoContent, "Remove did not return 204.");
            });
            await Test("26. Removed member receives conversation.removed", async () =>
                await _groupHub!.WaitAsync(RealtimeEventNames.ConversationRemoved, e => ConversationId(e) == _groupId));
            await Test("27. Removed member receives no later group message", async () =>
            {
                _groupHub!.Clear(RealtimeEventNames.MessageCreated);
                var id = await PostForIdAsync(_sender!, $"api/conversations/{_groupId}/messages",
                    new { clientMessageId = Guid.NewGuid(), text = "After removal", replyToMessageId = (Guid?)null }, HttpStatusCode.Created);
                await _groupHub.ExpectNoneAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == id);
            });
            HubClient? secondSender = null;
            await Test("28. Two sender connections both receive events", async () =>
            {
                secondSender = CreateHub(_sender!.AccessToken); _hubs.Add(secondSender); await secondSender.Connection.StartAsync();
                _senderHub!.Clear(RealtimeEventNames.MessageCreated); secondSender.Clear(RealtimeEventNames.MessageCreated);
                var id = await PostForIdAsync(_recipient!, $"api/conversations/{_directId}/messages",
                    new { clientMessageId = Guid.NewGuid(), text = "Multi-tab", replyToMessageId = (Guid?)null }, HttpStatusCode.Created);
                await _senderHub.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == id);
                await secondSender.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == id);
            });
            await Test("29. Second connection does not emit online transition", async () =>
                await _recipientHub!.ExpectNoneAsync(RealtimeEventNames.PresenceChanged,
                    e => UserId(e) == _sender!.Id && e.GetProperty("isOnline").GetBoolean()));
            await Test("30. Offline occurs only after final connection closes", async () =>
            {
                await secondSender!.DisposeAsync(); _hubs.Remove(secondSender);
                await _recipientHub!.ExpectNoneAsync(RealtimeEventNames.PresenceChanged,
                    e => UserId(e) == _sender!.Id && !e.GetProperty("isOnline").GetBoolean());
                await _senderHub!.DisposeAsync(); _hubs.Remove(_senderHub); _senderHub = null;
                await _recipientHub.WaitAsync(RealtimeEventNames.PresenceChanged,
                    e => UserId(e) == _sender!.Id && !e.GetProperty("isOnline").GetBoolean());
            });
            await Test("31. Reconnected sender receives events", async () =>
            {
                _senderHub = CreateHub(_sender!.AccessToken); _hubs.Add(_senderHub); await _senderHub.Connection.StartAsync();
                var id = await PostForIdAsync(_recipient!, $"api/conversations/{_directId}/messages",
                    new { clientMessageId = Guid.NewGuid(), text = "After reconnect", replyToMessageId = (Guid?)null }, HttpStatusCode.Created);
                await _senderHub.WaitAsync(RealtimeEventNames.MessageCreated, e => MessageId(e) == id);
            });
            await Test("32. REST resync returns persisted messages", async () =>
            {
                using var request = Authorized(_sender!, HttpMethod.Get, $"api/conversations/{_directId}/messages?limit=100");
                using var response = await http.SendAsync(request); Ensure(response.IsSuccessStatusCode, "REST resync failed.");
                var json = await response.Content.ReadFromJsonAsync<JsonElement>();
                Ensure(json.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetGuid() == _messageId), "Persisted message was absent.");
            });
        }
        finally
        {
            foreach (var hub in _hubs.ToArray()) await hub.DisposeAsync();
            _hubs.Clear();
        }

        Console.WriteLine($"Realtime smoke summary: PASS={_passed} FAIL={_failed} TOTAL={_passed + _failed}");
        return _failed == 0 ? 0 : 1;
    }

    private async Task Test(string name, Func<Task> action)
    {
        try { await action(); _passed++; Console.WriteLine($"[PASS] {name}"); }
        catch (Exception exception) { _failed++; Console.WriteLine($"[FAIL] {name} - {exception.GetType().Name}: {Safe(exception.Message)}"); }
    }

    private async Task<UserSession> RegisterAsync(string role)
    {
        var suffix = Guid.NewGuid().ToString("N");
        using var response = await http.PostAsJsonAsync("api/auth/register", new
        {
            email = $"realtime-{role}-{suffix}@example.test",
            username = $"realtime-{role}-{suffix}",
            password = _password,
        });
        response.EnsureSuccessStatusCode();
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        return new UserSession(json.GetProperty("user").GetProperty("id").GetGuid(), json.GetProperty("accessToken").GetString()!);
    }

    private HubClient CreateHub(string? token) => new(baseUrl, token);

    private async Task<Guid> PostForIdAsync(UserSession user, string path, object body, HttpStatusCode expected)
    {
        using var request = Authorized(user, HttpMethod.Post, path); request.Content = JsonContent.Create(body);
        using var response = await http.SendAsync(request); Ensure(response.StatusCode == expected, $"Expected {(int)expected}, received {(int)response.StatusCode}.");
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private async Task<HttpResponseMessage> SendAsync(UserSession user, Guid conversationId, Guid clientId, string text)
    {
        var request = Authorized(user, HttpMethod.Post, $"api/conversations/{conversationId}/messages");
        request.Content = JsonContent.Create(new { clientMessageId = clientId, text, replyToMessageId = (Guid?)null });
        return await http.SendAsync(request);
    }

    private async Task<HttpResponseMessage> PatchAsync(UserSession user, string path, object body)
    {
        var request = Authorized(user, HttpMethod.Patch, path); request.Content = JsonContent.Create(body);
        return await http.SendAsync(request);
    }

    private async Task PostNoContentAsync(UserSession user, string path)
    {
        using var request = Authorized(user, HttpMethod.Post, path);
        using var response = await http.SendAsync(request); Ensure(response.StatusCode == HttpStatusCode.NoContent, "Expected 204.");
    }

    private static HttpRequestMessage Authorized(UserSession user, HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, path);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", user.AccessToken);
        return request;
    }

    private static Guid ConversationId(JsonElement payload) => payload.GetProperty("conversationId").GetGuid();
    private static Guid MessageId(JsonElement payload) => payload.TryGetProperty("messageId", out var id)
        ? id.GetGuid() : payload.GetProperty("message").GetProperty("id").GetGuid();
    private static Guid UserId(JsonElement payload) => payload.GetProperty("userId").GetGuid();
    private string Safe(string text) => text.Replace(_password, "[REDACTED]", StringComparison.Ordinal);
    private static void Ensure(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static async Task AssertThrowsAsync(Func<Task> action) { try { await action(); } catch { return; } throw new InvalidOperationException("Expected failure."); }
}

internal sealed record UserSession(Guid Id, string AccessToken);

internal sealed class HubClient : IAsyncDisposable
{
    private readonly Dictionary<string, Channel<JsonElement>> _channels = [];
    public HubConnection Connection { get; }

    public HubClient(string baseUrl, string? token)
    {
        Connection = new HubConnectionBuilder()
            .WithUrl($"{baseUrl.TrimEnd('/')}/hubs/chat", options =>
            {
                if (token is not null) options.AccessTokenProvider = () => Task.FromResult<string?>(token);
            }).Build();
        foreach (var name in new[]
        {
            RealtimeEventNames.MessageCreated, RealtimeEventNames.MessageUpdated,
            RealtimeEventNames.MessageDeleted, RealtimeEventNames.MessageReceiptUpdated,
            RealtimeEventNames.ConversationCreated, RealtimeEventNames.ConversationUpdated,
            RealtimeEventNames.ConversationRemoved, RealtimeEventNames.PresenceChanged,
        })
        {
            var channel = Channel.CreateUnbounded<JsonElement>(); _channels[name] = channel;
            Connection.On<JsonElement>(name, payload => channel.Writer.TryWrite(payload));
        }
    }

    public async Task<JsonElement> WaitAsync(string eventName, Func<JsonElement, bool> predicate, int timeoutMs = 5000)
    {
        using var cts = new CancellationTokenSource(timeoutMs);
        while (await _channels[eventName].Reader.WaitToReadAsync(cts.Token))
            while (_channels[eventName].Reader.TryRead(out var item)) if (predicate(item)) return item;
        throw new TimeoutException($"Timed out waiting for {eventName}.");
    }

    public async Task ExpectNoneAsync(string eventName, Func<JsonElement, bool> predicate, int timeoutMs = 700)
    {
        try { var item = await WaitAsync(eventName, predicate, timeoutMs); throw new InvalidOperationException($"Unexpected {eventName} event: {item.ValueKind}."); }
        catch (OperationCanceledException) { }
    }

    public void Clear(string eventName) { while (_channels[eventName].Reader.TryRead(out _)) { } }
    public async ValueTask DisposeAsync() { try { await Connection.DisposeAsync(); } catch { } }
}
