import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
import 'package:material_ui/material_ui.dart';
import '../../../core/network/local_backend_session.dart';
import '../../../core/widgets/study_panel.dart';

class TopicLearningScreen extends ConsumerStatefulWidget {
  const TopicLearningScreen({super.key, required this.session, required this.topicId, required this.title});
  final LocalBackendSession session;
  final String topicId;
  final String title;
  @override
  ConsumerState<TopicLearningScreen> createState() => _TopicLearningScreenState();
}

class _TopicLearningScreenState extends ConsumerState<TopicLearningScreen> {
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
      'learning/topics/${Uri.encodeComponent(widget.topicId)}/lessons', cancelToken: request);
    final rows = response.data;
    if (rows == null) throw const FormatException('Missing lesson list');
    return rows.map((row) => Map<String, dynamic>.from(row as Map)).toList();
  }

  void _retry() {
    _request.cancel();
    _request = CancelToken();
    setState(() => _lessons = _load(_request));
  }
  @override
  void dispose() { _request.cancel(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Topic overview'), actions: [
        IconButton(onPressed: _retry, icon: const Icon(Icons.refresh), tooltip: 'Refresh lessons'),
      ]),
      body: SafeArea(child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _lessons,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snapshot.hasError) return Center(child: TextButton(onPressed: _retry, child: const Text('Unable to load lessons · Retry')));
          final lessons = snapshot.data ?? [];
          return ListView.builder(
            padding: const EdgeInsets.all(20),
            itemCount: lessons.isEmpty ? 2 : lessons.length + 1,
            itemBuilder: (context, index) {
              if (index == 0) { return Padding(padding: const EdgeInsets.only(bottom: 20), child: Column(
                crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(widget.title, style: theme.textTheme.headlineMedium),
                  const SizedBox(height: 8), Text('${lessons.length} published lessons'),
                ])); }
              if (lessons.isEmpty) return const Card(child: ListTile(title: Text('Study material not published yet')));
              final lesson = lessons[index - 1];
              return Card(child: ListTile(
                title: Text('${lesson['title'] ?? 'Lesson'}'),
                subtitle: Text('${lesson['summary'] ?? ''}', maxLines: 3, overflow: TextOverflow.ellipsis),
                trailing: const Icon(Icons.chevron_right),
                onTap: lesson['id'] is! String ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(
                  builder: (_) => _LessonReader(session: widget.session, id: lesson['id'] as String, title: '${lesson['title'] ?? 'Lesson'}'),
                )),
              ));
            },
          );
        },
      )),
    );
  }
}

class _LessonReader extends ConsumerStatefulWidget {
  const _LessonReader({required this.session, required this.id, required this.title});
  final LocalBackendSession session;
  final String id;
  final String title;
  @override
  ConsumerState<_LessonReader> createState() => _LessonReaderState();
}

class _LessonReaderState extends ConsumerState<_LessonReader> {
  CancelToken _request = CancelToken();
  late Future<Map<String, dynamic>> _detail;
  List<String> _paragraphs = const [];
  @override
  void initState() { super.initState(); _detail = _load(); }
  Future<Map<String, dynamic>> _load() async {
    final request = _request;
    await widget.session.ensureAccess();
    final response = await widget.session.client.get<Map<String, dynamic>>(
      'learning/lessons/${Uri.encodeComponent(widget.id)}', cancelToken: request);
    final data = response.data ?? (throw const FormatException('Missing lesson detail'));
    if (!request.isCancelled) _paragraphs = splitLessonBlocks('${data['bodyText'] ?? ''}');
    return data;
  }
  void _retry() {
    _request.cancel(); _request = CancelToken();
    setState(() => _detail = _load());
  }
  @override
  void dispose() { _request.cancel(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final style = theme.textTheme.bodyLarge?.apply(fontSizeFactor: ref.watch(readingSizeProvider).multiplier);
    return Scaffold(appBar: AppBar(title: Text(widget.title)), body: SafeArea(
      child: FutureBuilder<Map<String,dynamic>>(future: _detail, builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snapshot.hasError) return Center(child: TextButton(onPressed: _retry, child: const Text('Unable to load lesson · Retry')));
        final lesson = snapshot.data!;
        final paragraphs = _paragraphs;
        return ListView.builder(padding: const EdgeInsets.all(20), itemCount: paragraphs.length + 2,
          itemBuilder: (context, index) {
            if (index == 0) { return Padding(padding: const EdgeInsets.only(bottom: 24), child: Column(
              crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${lesson['title'] ?? widget.title}', style: theme.textTheme.headlineMedium),
                const SizedBox(height: 8),
                const Text('Published study notes'),
                if ('${lesson['summary'] ?? ''}'.trim().isNotEmpty) ...[
                  const SizedBox(height: 16),
                  StudyHero(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('LESSON OVERVIEW', style: TextStyle(color: Color(0xFFD1F879), fontWeight: FontWeight.w700, fontSize: 11)),
                    const SizedBox(height: 10),
                    Text('${lesson['summary'] ?? ''}', style: style?.copyWith(color: Colors.white)),
                  ])),
                ],
              ])); }
            if (index == paragraphs.length + 1) return Text('Source: ${lesson['sourceTitle'] ?? 'Not specified'}', style: theme.textTheme.bodySmall);
            return Padding(padding: const EdgeInsets.only(bottom: 14), child: _lessonBlock(context, paragraphs[index-1], style));
          });
      }),
    ));
  }
}

List<String> splitLessonBlocks(String body) {
  final blocks = <String>[];
  final buffer = <String>[];
  var fenced = false;
  void flush() {
    if (buffer.isNotEmpty) {
      blocks.add(buffer.join('\n'));
      buffer.clear();
    }
  }
  for (final line in body.split('\n')) {
    if (line.trimLeft().startsWith('```')) {
      if (!fenced) flush();
      buffer.add(line);
      fenced = !fenced;
      if (!fenced) flush();
    } else if (!fenced && line.trim().isEmpty) {
      flush();
    } else {
      buffer.add(line);
    }
  }
  flush();
  return blocks;
}

Widget _lessonBlock(BuildContext context, String block, TextStyle? style) {
  final theme = Theme.of(context);
  if (block.startsWith('```')) {
    final lines = block.split('\n');
    final end = lines.last.trim() == '```' ? lines.length - 1 : lines.length;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: theme.colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(10)),
      child: SingleChildScrollView(scrollDirection: Axis.horizontal,
        child: Text(lines.sublist(1, end < 1 ? 1 : end).join('\n'), style: style?.copyWith(fontFamily: 'monospace'))),
    );
  }
  final heading = RegExp(r'^(#{1,6})\s+(.+)$').firstMatch(block);
  if (heading != null) {
    return Text(heading.group(2)!, style: heading.group(1)!.length <= 2 ? theme.textTheme.titleLarge : theme.textTheme.titleMedium);
  }
  final text = block.replaceAllMapped(RegExp(r'^[-*]\s+', multiLine: true), (_) => '• ');
  final spans = <TextSpan>[];
  var offset = 0;
  for (final match in RegExp(r'\*\*(.+?)\*\*|`([^`]+)`').allMatches(text)) {
    spans.add(TextSpan(text: text.substring(offset, match.start)));
    spans.add(TextSpan(text: match.group(1) ?? match.group(2), style: match.group(1) != null ? const TextStyle(fontWeight: FontWeight.bold) : const TextStyle(fontFamily: 'monospace')));
    offset = match.end;
  }
  spans.add(TextSpan(text: text.substring(offset)));
  return Text.rich(TextSpan(children: spans), style: style?.copyWith(height: 1.65));
}
