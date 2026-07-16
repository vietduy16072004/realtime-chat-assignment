namespace RealtimeChat.Application.Common.Exceptions;

public sealed class DuplicateMessageRaceException()
    : Exception("The message was created concurrently.");
