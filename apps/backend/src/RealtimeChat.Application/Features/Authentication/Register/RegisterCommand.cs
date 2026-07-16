namespace RealtimeChat.Application.Features.Authentication.Register;

public sealed record RegisterCommand(string Email, string Username, string Password);
