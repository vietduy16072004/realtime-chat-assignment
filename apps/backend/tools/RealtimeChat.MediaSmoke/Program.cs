using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using RealtimeChat.Contracts.Realtime;

var baseUrl = Argument(args, "--base-url") ?? "http://localhost:5160";
using var http = new HttpClient { BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/") };
return await new MediaSmoke(http, baseUrl).RunAsync();

static string? Argument(string[] values, string name)
{
    var index = Array.IndexOf(values, name);
    return index >= 0 && index + 1 < values.Length ? values[index + 1] : null;
}

internal sealed class MediaSmoke(HttpClient http, string baseUrl)
{
    private readonly string _password = $"MediaA1-{Guid.NewGuid():N}";
    private readonly List<HubProbe> _hubs = [];
    private int _passed;
    private int _failed;
    private Session _sender = default!;
    private Session _recipient = default!;
    private Session _outsider = default!;
    private HubProbe _senderHub = default!;
    private HubProbe _recipientHub = default!;
    private HubProbe _outsiderHub = default!;
    private Guid _conversationId;
    private Guid _assetId;
    private Guid _messageId;
    private Guid _clientMessageId;
    private JsonElement _message;

    public async Task<int> RunAsync()
    {
        try
        {
            await Test("1. Health", async () => Ensure((await http.GetAsync("api/health")).IsSuccessStatusCode, "health failed"));
            await Test("2. Register sender, recipient and outsider", async () =>
            {
                _sender = await Register("sender");
                _recipient = await Register("recipient");
                _outsider = await Register("outsider");
                _senderHub = await Connect(_sender); _recipientHub = await Connect(_recipient); _outsiderHub = await Connect(_outsider);
            });
            await Test("3. Create direct conversation", async () =>
            {
                using var response = await SendJson(_sender, HttpMethod.Post, "api/conversations/direct", new { otherUserId = _recipient.Id });
                Ensure(response.StatusCode is HttpStatusCode.Created or HttpStatusCode.OK, "conversation creation failed");
                _conversationId = (await Json(response)).GetProperty("id").GetGuid();
            });
            await Test("4. Reject invalid image bytes", async () => Ensure(
                (await Upload(_sender, [1, 2, 3], "invalid.png", "image/png")).StatusCode == HttpStatusCode.BadRequest,
                "invalid bytes accepted"));
            await Test("5. Reject unsupported image format", async () => Ensure(
                (await Upload(_sender, [71, 73, 70, 56, 57, 97], "image.gif", "image/gif")).StatusCode == HttpStatusCode.BadRequest,
                "unsupported format accepted"));
            await Test("6. Upload valid PNG", async () =>
            {
                using var response = await Upload(_sender, CreatePng(), "smoke.png", "image/png");
                Ensure(response.StatusCode == HttpStatusCode.Created, "valid upload failed");
                _assetId = (await Json(response)).GetProperty("id").GetGuid();
            });
            await Test("7. Owner previews unattached image", async () => Ensure(
                (await Get(_sender, $"api/media/images/{_assetId}/content")).IsSuccessStatusCode, "owner preview failed"));
            await Test("8. Outsider cannot preview unattached image", async () => Ensure(
                (await Get(_outsider, $"api/media/images/{_assetId}/content")).StatusCode == HttpStatusCode.NotFound,
                "outsider previewed unattached media"));
            await Test("9. Send image message", async () =>
            {
                _clientMessageId = Guid.NewGuid();
                using var response = await SendImage(_clientMessageId, _assetId, "Smoke caption");
                Ensure(response.StatusCode == HttpStatusCode.Created, "image send failed");
                _message = await Json(response);
                _messageId = _message.GetProperty("id").GetGuid();
            });
            await Test("10. REST response type is Image", () => Completed(
                _message.GetProperty("type").GetString() == "Image", "wrong message type"));
            await Test("11. REST response contains media metadata", () => Completed(
                _message.GetProperty("media").GetProperty("id").GetGuid() == _assetId, "media metadata missing"));
            await Test("12. Downloaded bytes decode as PNG", async () =>
            {
                using var response = await Get(_sender, $"api/media/images/{_assetId}/content");
                var bytes = await response.Content.ReadAsByteArrayAsync();
                Ensure(bytes.Length > 8 && bytes.AsSpan(0, 8).SequenceEqual(PngSignature), "download is not PNG");
            });
            await Test("13. Recipient downloads attached image", async () => Ensure(
                (await Get(_recipient, $"api/media/images/{_assetId}/content")).IsSuccessStatusCode, "recipient download failed"));
            await Test("14. Outsider cannot download attached image", async () => Ensure(
                (await Get(_outsider, $"api/media/images/{_assetId}/content")).StatusCode == HttpStatusCode.NotFound,
                "outsider downloaded media"));
            await Test("15. Sender and recipient receive message.created", async () =>
            {
                await _senderHub.Wait(RealtimeEventNames.MessageCreated, _messageId);
                await _recipientHub.Wait(RealtimeEventNames.MessageCreated, _messageId);
            });
            await Test("16. Outsider receives no image event", async () => await _outsiderHub.ExpectNone(
                RealtimeEventNames.MessageCreated, _messageId));
            await Test("17. Realtime media ID matches REST", () => Completed(
                _recipientHub.LastMediaId == _assetId, "realtime media mismatch"));
            await Test("18. Idempotent send returns same message", async () =>
            {
                _recipientHub.Clear();
                using var response = await SendImage(_clientMessageId, _assetId, " Smoke caption ");
                Ensure(response.StatusCode == HttpStatusCode.OK, "retry did not return 200");
                Ensure((await Json(response)).GetProperty("id").GetGuid() == _messageId, "retry returned another message");
            });
            await Test("19. Idempotent retry emits no duplicate event", async () => await _recipientHub.ExpectNone(
                RealtimeEventNames.MessageCreated, _messageId));
            await Test("20. Same asset cannot attach twice", async () => Ensure(
                (await SendImage(Guid.NewGuid(), _assetId, null)).StatusCode == HttpStatusCode.Conflict,
                "asset attached twice"));
            await Test("21. History contains image message", async () =>
            {
                using var response = await Get(_sender, $"api/conversations/{_conversationId}/messages?limit=50");
                var items = (await Json(response)).GetProperty("items").EnumerateArray();
                Ensure(items.Any(x => x.GetProperty("id").GetGuid() == _messageId && x.GetProperty("media").ValueKind == JsonValueKind.Object), "history missing image");
            });
            await Test("22. Conversation preview reports Image", async () =>
            {
                using var response = await Get(_sender, "api/conversations");
                var list = await Json(response);
                var conversation = list.EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == _conversationId);
                Ensure(conversation.GetProperty("lastMessage").GetProperty("type").GetString() == "Image", "preview type mismatch");
            });
            await Test("23. Delivered and read receipts work", async () =>
            {
                Ensure((await PostEmpty(_recipient, $"api/conversations/{_conversationId}/messages/{_messageId}/delivered")).StatusCode == HttpStatusCode.NoContent, "delivered failed");
                Ensure((await PostEmpty(_recipient, $"api/conversations/{_conversationId}/messages/{_messageId}/read")).StatusCode == HttpStatusCode.NoContent, "read failed");
            });
            await Test("24. Reply to image message works", async () =>
            {
                using var response = await SendJson(_recipient, HttpMethod.Post, $"api/conversations/{_conversationId}/messages", new
                { clientMessageId = Guid.NewGuid(), text = "reply", replyToMessageId = _messageId });
                Ensure(response.StatusCode == HttpStatusCode.Created, "reply failed");
                Ensure((await Json(response)).GetProperty("replyTo").GetProperty("type").GetString() == "Image", "reply type missing");
            });
            await Test("25. Delete image message", async () => Ensure(
                (await Delete(_sender, $"api/conversations/{_conversationId}/messages/{_messageId}")).StatusCode == HttpStatusCode.NoContent,
                "message delete failed"));
            await Test("26. Deleted message hides caption and media", async () =>
            {
                using var response = await Get(_sender, $"api/conversations/{_conversationId}/messages?limit=50");
                var deleted = (await Json(response)).GetProperty("items").EnumerateArray().Single(x => x.GetProperty("id").GetGuid() == _messageId);
                Ensure(deleted.GetProperty("text").ValueKind == JsonValueKind.Null, "caption exposed");
                Ensure(deleted.GetProperty("media").ValueKind == JsonValueKind.Null, "media exposed");
            });
            await Test("27. Deleted content cannot be downloaded", async () => Ensure(
                (await Get(_sender, $"api/media/images/{_assetId}/content")).StatusCode == HttpStatusCode.NotFound,
                "deleted media downloaded"));
            await Test("28. Repeated message delete is idempotent", async () => Ensure(
                (await Delete(_sender, $"api/conversations/{_conversationId}/messages/{_messageId}")).StatusCode == HttpStatusCode.NoContent,
                "repeat delete failed"));
            Guid secondAsset = Guid.Empty;
            await Test("29. Upload second unattached image", async () =>
            {
                using var response = await Upload(_sender, CreatePng(), "second.png", "image/png");
                Ensure(response.StatusCode == HttpStatusCode.Created, "second upload failed");
                secondAsset = (await Json(response)).GetProperty("id").GetGuid();
            });
            await Test("30. Delete unattached image", async () => Ensure(
                (await Delete(_sender, $"api/media/images/{secondAsset}")).StatusCode == HttpStatusCode.NoContent,
                "asset delete failed"));
            await Test("31. Deleted unattached content cannot download", async () => Ensure(
                (await Get(_sender, $"api/media/images/{secondAsset}/content")).StatusCode == HttpStatusCode.NotFound,
                "deleted unattached media downloaded"));
            await Test("32. Unauthenticated upload and download rejected", async () =>
            {
                using var upload = await Upload(null, CreatePng(), "anonymous.png", "image/png");
                using var download = await http.GetAsync($"api/media/images/{_assetId}/content");
                Ensure(upload.StatusCode == HttpStatusCode.Unauthorized && download.StatusCode == HttpStatusCode.Unauthorized,
                    "anonymous media access accepted");
            });
        }
        finally
        {
            foreach (var hub in _hubs) await hub.DisposeAsync();
        }

        Console.WriteLine($"Media smoke summary: PASS={_passed} FAIL={_failed} TOTAL={_passed + _failed}");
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
        { email = $"media-{role}-{suffix}@example.test", username = $"media-{role}-{suffix}", password = _password });
        response.EnsureSuccessStatusCode();
        var json = await Json(response);
        return new(json.GetProperty("user").GetProperty("id").GetGuid(), json.GetProperty("accessToken").GetString()!);
    }

    private async Task<HubProbe> Connect(Session session)
    {
        var probe = new HubProbe(baseUrl, session.AccessToken);
        _hubs.Add(probe);
        await probe.StartAsync();
        return probe;
    }

    private Task<HttpResponseMessage> SendImage(Guid clientId, Guid assetId, string? caption) =>
        SendJson(_sender, HttpMethod.Post, $"api/conversations/{_conversationId}/messages/image",
            new { clientMessageId = clientId, mediaAssetId = assetId, caption, replyToMessageId = (Guid?)null });

    private async Task<HttpResponseMessage> Upload(Session? session, byte[] bytes, string fileName, string contentType)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "api/media/images");
        if (session is not null) request.Headers.Authorization = new("Bearer", session.AccessToken);
        var multipart = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes); file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        multipart.Add(file, "file", fileName); request.Content = multipart;
        return await http.SendAsync(request);
    }

    private Task<HttpResponseMessage> Get(Session session, string path) => Send(session, HttpMethod.Get, path, null);
    private Task<HttpResponseMessage> Delete(Session session, string path) => Send(session, HttpMethod.Delete, path, null);
    private Task<HttpResponseMessage> PostEmpty(Session session, string path) => Send(session, HttpMethod.Post, path, null);
    private Task<HttpResponseMessage> SendJson(Session session, HttpMethod method, string path, object body) =>
        Send(session, method, path, JsonContent.Create(body));

    private Task<HttpResponseMessage> Send(Session session, HttpMethod method, string path, HttpContent? content)
    {
        var request = new HttpRequestMessage(method, path) { Content = content };
        request.Headers.Authorization = new("Bearer", session.AccessToken);
        return http.SendAsync(request);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<JsonElement>();
    private static Task Completed(bool condition, string message) { Ensure(condition, message); return Task.CompletedTask; }
    private static void Ensure(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static readonly byte[] PngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
    private static byte[] CreatePng()
    {
        using var output = new MemoryStream(); output.Write(PngSignature);
        Span<byte> ihdr = stackalloc byte[13]; BinaryPrimitives.WriteUInt32BigEndian(ihdr, 1); BinaryPrimitives.WriteUInt32BigEndian(ihdr[4..], 1);
        ihdr[8] = 8; ihdr[9] = 6; WriteChunk(output, "IHDR", ihdr);
        using var raw = new MemoryStream(); using (var zlib = new ZLibStream(raw, CompressionLevel.SmallestSize, true)) zlib.Write([0, 0, 128, 255, 255]);
        WriteChunk(output, "IDAT", raw.ToArray()); WriteChunk(output, "IEND", []); return output.ToArray();
    }

    private static void WriteChunk(Stream output, string type, ReadOnlySpan<byte> data)
    {
        Span<byte> length = stackalloc byte[4]; BinaryPrimitives.WriteUInt32BigEndian(length, (uint)data.Length); output.Write(length);
        var typeBytes = System.Text.Encoding.ASCII.GetBytes(type); output.Write(typeBytes); output.Write(data);
        var crcData = new byte[typeBytes.Length + data.Length]; typeBytes.CopyTo(crcData, 0); data.CopyTo(crcData.AsSpan(typeBytes.Length));
        Span<byte> crc = stackalloc byte[4]; BinaryPrimitives.WriteUInt32BigEndian(crc, Crc32(crcData)); output.Write(crc);
    }

    private static uint Crc32(ReadOnlySpan<byte> data)
    {
        var crc = 0xffffffffu;
        foreach (var value in data) { crc ^= value; for (var i = 0; i < 8; i++) crc = (crc >> 1) ^ (0xedb88320u & (uint)-(int)(crc & 1)); }
        return ~crc;
    }
}

internal sealed record Session(Guid Id, string AccessToken);

internal sealed class HubProbe : IAsyncDisposable
{
    private readonly ConcurrentQueue<JsonElement> _events = new();
    public Guid? LastMediaId { get; private set; }
    public HubConnection Connection { get; }

    public HubProbe(string baseUrl, string token)
    {
        Connection = new HubConnectionBuilder().WithUrl($"{baseUrl.TrimEnd('/')}/hubs/chat", o => o.AccessTokenProvider = () => Task.FromResult<string?>(token)).Build();
        Connection.On<JsonElement>(RealtimeEventNames.MessageCreated, payload =>
        {
            _events.Enqueue(payload);
            if (payload.TryGetProperty("message", out var message)
                && message.TryGetProperty("media", out var media)
                && media.ValueKind == JsonValueKind.Object)
                LastMediaId = media.GetProperty("id").GetGuid();
        });
    }

    public Task StartAsync() => Connection.StartAsync();
    public void Clear() { while (_events.TryDequeue(out _)) { } }

    public async Task Wait(string eventName, Guid messageId)
    {
        var until = DateTime.UtcNow.AddSeconds(5);
        while (DateTime.UtcNow < until)
        {
            if (_events.Any(x => MessageId(x) == messageId)) return;
            await Task.Delay(50);
        }
        throw new TimeoutException($"{eventName} was not received");
    }

    public async Task ExpectNone(string eventName, Guid messageId)
    {
        await Task.Delay(800);
        if (_events.Any(x => MessageId(x) == messageId)) throw new InvalidOperationException($"unexpected {eventName}");
    }

    private static Guid MessageId(JsonElement payload) =>
        payload.TryGetProperty("message", out var message) ? message.GetProperty("id").GetGuid() : Guid.Empty;

    public async ValueTask DisposeAsync() { await Connection.DisposeAsync(); }
}
