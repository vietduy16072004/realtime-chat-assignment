namespace RealtimeChat.Application.Common.Exceptions;

public sealed class MediaStorageException(string message = "Media storage operation failed.", Exception? innerException = null)
    : Exception(message, innerException);
