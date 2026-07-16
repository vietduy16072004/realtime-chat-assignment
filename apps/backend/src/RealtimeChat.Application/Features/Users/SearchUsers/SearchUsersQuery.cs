namespace RealtimeChat.Application.Features.Users.SearchUsers;

public sealed record SearchUsersQuery(string Query, int Limit = 20);
