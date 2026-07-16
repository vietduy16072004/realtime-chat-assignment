namespace RealtimeChat.Application.Common.Exceptions;

public sealed class AuthenticationException(string message) : Exception(message);
