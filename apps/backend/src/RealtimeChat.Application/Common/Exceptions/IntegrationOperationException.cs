namespace RealtimeChat.Application.Common.Exceptions;

public enum IntegrationOperationFailureKind
{
    InvalidArgument,
    NotFound,
}

public sealed class IntegrationOperationException(
    string code,
    string message,
    IntegrationOperationFailureKind kind) : Exception(message)
{
    public string Code { get; } = code;
    public IntegrationOperationFailureKind Kind { get; } = kind;
}
