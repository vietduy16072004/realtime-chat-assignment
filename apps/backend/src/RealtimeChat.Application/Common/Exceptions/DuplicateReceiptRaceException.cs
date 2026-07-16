namespace RealtimeChat.Application.Common.Exceptions;

public sealed class DuplicateReceiptRaceException()
    : Exception("The message receipt was created concurrently.");
