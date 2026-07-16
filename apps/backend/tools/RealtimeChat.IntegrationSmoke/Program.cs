using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

var baseUrl = Argument(args, "--base-url") ?? "http://localhost:5160";
var integrationKey = Environment.GetEnvironmentVariable("REALTIMECHAT_INTEGRATION_KEY");
if (string.IsNullOrWhiteSpace(integrationKey))
{
    Console.WriteLine("[FAIL] REALTIMECHAT_INTEGRATION_KEY is not configured in the process environment.");
    return 1;
}
using var http = new HttpClient { BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/") };
return await new IntegrationSmoke(http, integrationKey).RunAsync();

static string? Argument(string[] values, string name)
{
    var index = Array.IndexOf(values, name);
    return index >= 0 && index + 1 < values.Length ? values[index + 1] : null;
}

internal sealed class IntegrationSmoke(HttpClient http, string integrationKey)
{
    private readonly string _password = $"IntegrationA1-{Guid.NewGuid():N}";
    private int _passed;
    private int _failed;
    private Session _owner = default!;
    private Session _actor = default!;
    private Session _outsider = default!;
    private Guid _groupId;
    private Guid _directId;
    private Guid _messageId;
    private Guid _clientMessageId;

    public async Task<int> RunAsync()
    {
        await Test("1. Health live", async () => Ensure(
            (await http.GetAsync("api/health/live")).StatusCode == HttpStatusCode.OK, "live failed"));
        await Test("2. Health ready", async () => Ensure(
            (await http.GetAsync("api/health/ready")).StatusCode == HttpStatusCode.OK, "ready failed"));
        await Test("3. Missing integration key rejected", async () => Ensure(
            (await http.GetAsync("api/integration/conversations")).StatusCode == HttpStatusCode.Unauthorized,
            "missing key accepted"));
        await Test("4. Invalid integration key rejected", async () =>
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, "api/integration/conversations");
            request.Headers.Add("X-Integration-Key", "invalid-smoke-key");
            Ensure((await http.SendAsync(request)).StatusCode == HttpStatusCode.Unauthorized, "invalid key accepted");
        });
        await Test("5. Valid integration key accepted", async () => Ensure(
            (await Integration(HttpMethod.Get, "api/integration/conversations")).StatusCode == HttpStatusCode.OK,
            "valid key rejected"));
        await Test("6. Register runtime actor, member and outsider", async () =>
        {
            _owner = await Register("owner"); _actor = await Register("actor"); _outsider = await Register("outsider");
        });
        await Test("7. Create group through normal API", async () =>
        {
            using var response = await UserJson(_owner, HttpMethod.Post, "api/conversations/groups", new
            { title = "Integration smoke", memberUserIds = new[] { _outsider.Id } });
            Ensure(response.StatusCode == HttpStatusCode.Created, "group creation failed");
            _groupId = (await Json(response)).GetProperty("id").GetGuid();
            using var direct = await UserJson(_owner, HttpMethod.Post, "api/conversations/direct", new { otherUserId = _actor.Id });
            Ensure(direct.StatusCode is HttpStatusCode.Created or HttpStatusCode.OK, "direct creation failed");
            _directId = (await Json(direct)).GetProperty("id").GetGuid();
        });
        await Test("8. List all conversations", async () =>
        {
            using var response = await Integration(HttpMethod.Get, "api/integration/conversations?limit=100");
            var items = (await Json(response)).GetProperty("items").EnumerateArray();
            Ensure(items.Any(x => x.GetProperty("id").GetGuid() == _groupId), "group absent from list");
        });
        await Test("9. Conversation detail", async () =>
        {
            using var response = await Integration(HttpMethod.Get, $"api/integration/conversations/{_groupId}");
            Ensure(response.IsSuccessStatusCode && (await Json(response)).GetProperty("id").GetGuid() == _groupId,
                "detail failed");
        });
        await Test("10. Actor joins group", async () => Ensure(
            (await IntegrationJson(HttpMethod.Post, $"api/integration/conversations/{_groupId}/join",
                new { actorUserId = _actor.Id })).StatusCode == HttpStatusCode.OK, "join failed"));
        await Test("11. Join retry is idempotent", async () => Ensure(
            (await IntegrationJson(HttpMethod.Post, $"api/integration/conversations/{_groupId}/join",
                new { actorUserId = _actor.Id })).StatusCode == HttpStatusCode.OK, "join retry failed"));
        await Test("12. Actor sends text", async () =>
        {
            _clientMessageId = Guid.NewGuid();
            using var response = await SendIntegrationMessage(_clientMessageId, "integration smoke message");
            Ensure(response.StatusCode == HttpStatusCode.Created, "send failed");
            _messageId = (await Json(response)).GetProperty("message").GetProperty("id").GetGuid();
        });
        await Test("13. Idempotent send returns same ID", async () =>
        {
            using var response = await SendIntegrationMessage(_clientMessageId, " integration smoke message ");
            Ensure(response.StatusCode == HttpStatusCode.OK, "retry status invalid");
            Ensure((await Json(response)).GetProperty("message").GetProperty("id").GetGuid() == _messageId,
                "retry ID differs");
        });
        await Test("14. Conflicting clientMessageId returns 409", async () => Ensure(
            (await SendIntegrationMessage(_clientMessageId, "different")).StatusCode == HttpStatusCode.Conflict,
            "conflict accepted"));
        await Test("15. Read conversation messages", async () =>
        {
            using var response = await Integration(HttpMethod.Get,
                $"api/integration/conversations/{_groupId}/messages?limit=100");
            Ensure((await Json(response)).GetProperty("items").EnumerateArray()
                .Any(x => x.GetProperty("id").GetGuid() == _messageId), "message absent");
        });
        await Test("16. Read system messages for last 24 hours", async () =>
        {
            var from = Uri.EscapeDataString(DateTimeOffset.UtcNow.AddHours(-24).ToString("O"));
            using var response = await Integration(HttpMethod.Get, $"api/integration/messages?from={from}&limit=200");
            Ensure(response.IsSuccessStatusCode, "system range failed");
        });
        await Test("17. Time range contains integration message", async () =>
        {
            var from = Uri.EscapeDataString(DateTimeOffset.UtcNow.AddHours(-24).ToString("O"));
            using var response = await Integration(HttpMethod.Get, $"api/integration/messages?from={from}&limit=200");
            Ensure((await Json(response)).GetProperty("items").EnumerateArray()
                .Any(x => x.GetProperty("id").GetGuid() == _messageId), "range missing message");
        });
        await Test("18. Deleted content remains hidden", async () =>
        {
            Ensure((await User(_actor, HttpMethod.Delete,
                $"api/conversations/{_groupId}/messages/{_messageId}")).StatusCode == HttpStatusCode.NoContent,
                "delete failed");
            using var response = await Integration(HttpMethod.Get,
                $"api/integration/conversations/{_groupId}/messages?limit=100");
            var item = (await Json(response)).GetProperty("items").EnumerateArray()
                .Single(x => x.GetProperty("id").GetGuid() == _messageId);
            Ensure(item.GetProperty("isDeleted").GetBoolean(), "delete flag missing");
            Ensure(item.GetProperty("text").ValueKind == JsonValueKind.Null, "deleted text exposed");
            Ensure(item.GetProperty("media").ValueKind == JsonValueKind.Null, "deleted media exposed");
        });
        await Test("19. Pagination has no duplicate IDs", async () =>
        {
            using var first = await Integration(HttpMethod.Get,
                $"api/integration/conversations/{_groupId}/messages?limit=1");
            var page = await Json(first); var firstId = page.GetProperty("items")[0].GetProperty("id").GetGuid();
            if (page.GetProperty("hasMore").GetBoolean())
            {
                var cursor = Uri.EscapeDataString(page.GetProperty("nextCursor").GetString()!);
                using var second = await Integration(HttpMethod.Get,
                    $"api/integration/conversations/{_groupId}/messages?limit=1&cursor={cursor}");
                Ensure((await Json(second)).GetProperty("items")[0].GetProperty("id").GetGuid() != firstId,
                    "duplicate pagination ID");
            }
        });
        await Test("20. Direct conversation cannot be joined", async () => Ensure(
            (await IntegrationJson(HttpMethod.Post, $"api/integration/conversations/{_directId}/join",
                new { actorUserId = _outsider.Id })).StatusCode == HttpStatusCode.BadRequest,
            "direct join accepted"));
        await Test("21. JWT alone cannot access integration API", async () => Ensure(
            (await User(_owner, HttpMethod.Get, "api/integration/conversations")).StatusCode == HttpStatusCode.Unauthorized,
            "JWT gained integration access"));
        await Test("22. Integration key cannot access normal user endpoint", async () => Ensure(
            (await Integration(HttpMethod.Get, "api/auth/me")).StatusCode == HttpStatusCode.Unauthorized,
            "integration key gained user access"));

        Console.WriteLine($"Integration smoke summary: PASS={_passed} FAIL={_failed} TOTAL={_passed + _failed}");
        return _failed == 0 ? 0 : 1;
    }

    private async Task Test(string name, Func<Task> action)
    {
        try { await action(); _passed++; Console.WriteLine($"[PASS] {name}"); }
        catch (Exception exception) { _failed++; Console.WriteLine($"[FAIL] {name} - {exception.GetType().Name}"); }
    }

    private async Task<Session> Register(string role)
    {
        var suffix = Guid.NewGuid().ToString("N");
        using var response = await http.PostAsJsonAsync("api/auth/register", new
        { email = $"integration-{role}-{suffix}@example.test", username = $"integration-{role}-{suffix}", password = _password });
        response.EnsureSuccessStatusCode(); var json = await Json(response);
        return new(json.GetProperty("user").GetProperty("id").GetGuid(), json.GetProperty("accessToken").GetString()!);
    }

    private Task<HttpResponseMessage> SendIntegrationMessage(Guid clientId, string text) =>
        IntegrationJson(HttpMethod.Post, $"api/integration/conversations/{_groupId}/messages",
            new { actorUserId = _actor.Id, clientMessageId = clientId, text, replyToMessageId = (Guid?)null });

    private Task<HttpResponseMessage> Integration(HttpMethod method, string path) => Send(method, path, null, null, true);
    private Task<HttpResponseMessage> IntegrationJson(HttpMethod method, string path, object body) =>
        Send(method, path, JsonContent.Create(body), null, true);
    private Task<HttpResponseMessage> User(Session session, HttpMethod method, string path) =>
        Send(method, path, null, session, false);
    private Task<HttpResponseMessage> UserJson(Session session, HttpMethod method, string path, object body) =>
        Send(method, path, JsonContent.Create(body), session, false);

    private Task<HttpResponseMessage> Send(
        HttpMethod method, string path, HttpContent? content, Session? session, bool withIntegrationKey)
    {
        var request = new HttpRequestMessage(method, path) { Content = content };
        if (session is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        if (withIntegrationKey) request.Headers.Add("X-Integration-Key", integrationKey);
        return http.SendAsync(request);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>();
    private static void Ensure(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
}

internal sealed record Session(Guid Id, string AccessToken);
