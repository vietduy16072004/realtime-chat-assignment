namespace RealtimeChat.Api.Realtime;

public sealed record ConnectionAddedResult(bool TransitionedOnline);
public sealed record ConnectionRemovedResult(Guid? UserId, bool TransitionedOffline);

public interface IRealtimeConnectionTracker
{
    ConnectionAddedResult Add(Guid userId, string connectionId);
    ConnectionRemovedResult Remove(string connectionId);
    IReadOnlyCollection<string> GetConnections(Guid userId);
}

public sealed class RealtimeConnectionTracker : IRealtimeConnectionTracker
{
    private readonly object _gate = new();
    private readonly Dictionary<Guid, HashSet<string>> _connectionsByUser = [];
    private readonly Dictionary<string, Guid> _usersByConnection = new(StringComparer.Ordinal);

    public ConnectionAddedResult Add(Guid userId, string connectionId)
    {
        lock (_gate)
        {
            if (_usersByConnection.TryGetValue(connectionId, out var existingUser))
                return new ConnectionAddedResult(false);
            if (!_connectionsByUser.TryGetValue(userId, out var connections))
            {
                connections = new HashSet<string>(StringComparer.Ordinal);
                _connectionsByUser[userId] = connections;
            }
            var transitionedOnline = connections.Count == 0;
            connections.Add(connectionId);
            _usersByConnection[connectionId] = userId;
            return new ConnectionAddedResult(transitionedOnline);
        }
    }

    public ConnectionRemovedResult Remove(string connectionId)
    {
        lock (_gate)
        {
            if (!_usersByConnection.Remove(connectionId, out var userId))
                return new ConnectionRemovedResult(null, false);
            if (!_connectionsByUser.TryGetValue(userId, out var connections))
                return new ConnectionRemovedResult(userId, false);
            connections.Remove(connectionId);
            if (connections.Count > 0) return new ConnectionRemovedResult(userId, false);
            _connectionsByUser.Remove(userId);
            return new ConnectionRemovedResult(userId, true);
        }
    }

    public IReadOnlyCollection<string> GetConnections(Guid userId)
    {
        lock (_gate)
        {
            return _connectionsByUser.TryGetValue(userId, out var connections)
                ? connections.ToArray()
                : [];
        }
    }
}
