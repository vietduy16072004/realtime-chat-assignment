using System.Buffers.Binary;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;

namespace RealtimeChat.Application.Features.Integration;

internal static class IntegrationCursorCodec
{
    private const int MessageCursorLength = 24;
    private const int ConversationCursorLength = 33;

    public static string Encode(IntegrationMessageCursor cursor)
    {
        Span<byte> bytes = stackalloc byte[MessageCursorLength];
        BinaryPrimitives.WriteInt64BigEndian(bytes, cursor.CreatedAt.UtcTicks);
        cursor.Id.TryWriteBytes(bytes[8..], bigEndian: true, out _);
        return Base64Url(bytes);
    }

    public static IntegrationMessageCursor DecodeMessage(string value)
    {
        var bytes = Decode(value, MessageCursorLength);
        return new IntegrationMessageCursor(ReadTime(bytes), ReadId(bytes[8..]));
    }

    public static string Encode(IntegrationConversationCursor cursor)
    {
        Span<byte> bytes = stackalloc byte[ConversationCursorLength];
        bytes[0] = cursor.LastMessageAt.HasValue ? (byte)1 : (byte)0;
        BinaryPrimitives.WriteInt64BigEndian(bytes[1..], cursor.LastMessageAt?.UtcTicks ?? 0);
        BinaryPrimitives.WriteInt64BigEndian(bytes[9..], cursor.CreatedAt.UtcTicks);
        cursor.Id.TryWriteBytes(bytes[17..], bigEndian: true, out _);
        return Base64Url(bytes);
    }

    public static IntegrationConversationCursor DecodeConversation(string value)
    {
        var bytes = Decode(value, ConversationCursorLength);
        if (bytes[0] is not (0 or 1)) throw InvalidCursor();
        var lastTicks = BinaryPrimitives.ReadInt64BigEndian(bytes.AsSpan(1, 8));
        var created = new DateTimeOffset(
            BinaryPrimitives.ReadInt64BigEndian(bytes.AsSpan(9, 8)), TimeSpan.Zero);
        return new IntegrationConversationCursor(
            bytes[0] == 1 ? new DateTimeOffset(lastTicks, TimeSpan.Zero) : null,
            created,
            ReadId(bytes.AsSpan(17, 16)));
    }

    private static byte[] Decode(string value, int expectedLength)
    {
        try
        {
            var base64 = value.Replace('-', '+').Replace('_', '/');
            base64 = base64.PadRight(base64.Length + ((4 - base64.Length % 4) % 4), '=');
            var bytes = Convert.FromBase64String(base64);
            if (bytes.Length != expectedLength) throw InvalidCursor();
            return bytes;
        }
        catch (FormatException) { throw InvalidCursor(); }
    }

    private static DateTimeOffset ReadTime(ReadOnlySpan<byte> bytes)
    {
        try { return new DateTimeOffset(BinaryPrimitives.ReadInt64BigEndian(bytes), TimeSpan.Zero); }
        catch (ArgumentOutOfRangeException) { throw InvalidCursor(); }
    }

    private static Guid ReadId(ReadOnlySpan<byte> bytes)
    {
        var id = new Guid(bytes, bigEndian: true);
        return id == Guid.Empty ? throw InvalidCursor() : id;
    }

    private static string Base64Url(ReadOnlySpan<byte> bytes) =>
        Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static ValidationException InvalidCursor() => new("Integration cursor is invalid.");
}
