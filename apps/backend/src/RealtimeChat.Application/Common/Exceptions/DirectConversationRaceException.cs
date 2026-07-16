namespace RealtimeChat.Application.Common.Exceptions;

public sealed class DirectConversationRaceException() : Exception("The direct conversation was created concurrently.");
