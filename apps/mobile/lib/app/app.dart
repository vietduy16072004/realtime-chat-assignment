import 'package:flutter/material.dart';

class RealtimeChatApp extends StatelessWidget {
  const RealtimeChatApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Realtime Chat',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.indigo),
        useMaterial3: true,
      ),
      home: const _EnvironmentReadyPage(),
    );
  }
}

class _EnvironmentReadyPage extends StatelessWidget {
  const _EnvironmentReadyPage();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Realtime Chat', style: TextStyle(fontSize: 28)),
            SizedBox(height: 8),
            Text('Environment ready'),
          ],
        ),
      ),
    );
  }
}
