namespace RealtimeChat.Api.Realtime;

internal static class UserGroupName
{
    public static string For(Guid userId) => $"user:{userId:N}";
}
