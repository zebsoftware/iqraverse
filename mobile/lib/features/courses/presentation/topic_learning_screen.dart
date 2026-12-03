import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
import 'package:material_ui/material_ui.dart';
import '../../../core/network/local_backend_session.dart';

/// A topic reader backed only by authorized, published server lessons.
class TopicLearningScreen extends ConsumerStatefulWidget {
  const TopicLearningScreen({super.key, required this.session, required this.topicId, required this.title});
  final LocalBackendSession session;
  final String topicId;
  final String title;

  @override
  ConsumerState<TopicLearningScreen> createState() => _TopicLearningScreenState();
}

class _TopicLearningScreenState extends ConsumerState<TopicLearningScreen> {
  static const _detailBatchSize = 4;
  CancelToken _request = CancelToken();
  late Future<List<Map<String, dynamic>>> _lessons;

  @override
  void initState() {
    super.initState();
    _lessons = _load(_request);
  }

  Future<List<Map<String, dynamic>>> _load(CancelToken request) async {
    await widget.session.ensureAccess();
    final response = await widget.session.client.get<List<dynamic>>(
      'learning/topics/${Uri.encodeComponent(widget.topicId)}/lessons',
      cancelToken: request,
    );
    final rows = response.data;
    if (rows == null) throw const FormatException('Missing lesson list');
    final details = <Map<String, dynamic>>[];
    for (var offset = 0; offset < rows.length; offset += _detailBatchSize) {
      if (request.isCancelled) throw request.cancelError!;
      await widget.session.ensureAccess();
      final batch = await Future.wait(
        rows.skip(offset).take(_detailBatchSize).map((row) async {
          final id = (row as Map)['id'] as String;
          final detail = await widget.session.client.get<Map<String, dynamic>>(
            'learning/lessons/${Uri.encodeComponent(id)}',
            cancelToken: request,
          );
          return detail.data ?? (throw const FormatException('Missing lesson detail'));
        }),
      );
      details.addAll(batch);
    }
    return details;
  }

  void _retry() {
    _request.cancel();
    _request = CancelToken();
    final lessons = _load(_request);
    setState(() { _lessons = lessons; });
  }

  @override
  void dispose() {
    _request.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final readingStyle = theme.textTheme.bodyLarge?.apply(
      fontSizeFactor: ref.watch(readingSizeProvider).multiplier,
    );
    return Scaffold(
      appBar: AppBar(title: const Text('Topic overview'), actions: [
        IconButton(onPressed: _retry, icon: const Icon(Icons.refresh), tooltip: 'Refresh lessons'),
      ]),
      body: SafeArea(child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _lessons,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.info_outline, size: 48),
                const SizedBox(height: 12),
                Text(LocalBackendSession.safeError(snapshot.error!), textAlign: TextAlign.center),
                const SizedBox(height: 16),
                FilledButton(onPressed: _retry, child: const Text('Try again')),
              ],
            )));
          }
          final lessons = snapshot.data ?? [];
          return ListView(padding: const EdgeInsets.all(20), children: [
            Text('STUDY NOTES', style: theme.textTheme.labelLarge?.copyWith(color: theme.colorScheme.primary)),
            const SizedBox(height: 8),
            Text(widget.title, style: theme.textTheme.headlineMedium),
            const SizedBox(height: 12),
            Text('${lessons.length} published lessons'),
            const SizedBox(height: 20),
            if (lessons.isEmpty) Card(child: Padding(padding: const EdgeInsets.all(20), child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.menu_book_outlined, size: 32),
                const SizedBox(height: 12),
                Text('Study material not published yet', style: theme.textTheme.titleLarge),
                const Text('This topic is in the syllabus, but its full explanation is not available yet.'),
              ],
            ))),
            for (final lesson in lessons) ...[
              Card(child: Padding(padding: const EdgeInsets.all(20), child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${lesson['title'] ?? ''}', style: theme.textTheme.titleLarge),
                  const SizedBox(height: 12),
                  if ('${lesson['summary'] ?? ''}'.trim().isNotEmpty) Text('${lesson['summary']}', style: readingStyle?.copyWith(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 16),
                  const Divider(),
                  const SizedBox(height: 12),
                  if ('${lesson['bodyText'] ?? ''}'.trim().isEmpty)
                    const Text('Full explanation not available.')
                  else
                    for (final paragraph in '${lesson['bodyText']}'.split(RegExp(r'\n\s*\n')))
                      Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(paragraph, style: readingStyle?.copyWith(height: 1.65))),
                  const Divider(),
                  Text('Source: ${lesson['sourceTitle'] ?? 'Not specified'}', style: theme.textTheme.bodySmall),
                ],
              ))),
              const SizedBox(height: 8),
            ],
          ]);
        },
      )),
    );
  }
}
