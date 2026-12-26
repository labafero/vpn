#include <obs-module.h>
#include <obs-frontend-api.h>
#include <media-io/audio-io.h>
#include <QCheckBox>
#include <QComboBox>
#include <QDateTime>
#include <QDesktopServices>
#include <QFileInfo>
#include <QHBoxLayout>
#include <QLabel>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QJsonParseError>
#include <QLineEdit>
#include <QListWidget>
#include <QListWidgetItem>
#include <QMetaObject>
#include <QPlainTextEdit>
#include <QProcess>
#include <QProcessEnvironment>
#include <QPushButton>
#include <QSettings>
#include <QStringList>
#include <QTabWidget>
#include <QUrlQuery>
#include <QTimer>
#include <QUrl>
#include <QUuid>
#include <QElapsedTimer>
#include <QVBoxLayout>
#include <QWidget>
#include <algorithm>
#include <cmath>
#include <chrono>
#include <cstring>
#include <atomic>
#include <deque>
#include <mutex>
#include <vector>

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE("vpn-obs-plugin", "en-US")

namespace {
QString agentPython()
{
  const auto binary = QString::fromUtf8(obs_get_module_binary_path(obs_current_module()));
  return QFileInfo(binary).absolutePath() + "/runtime/python.exe";
}

struct AudioBlock {
  uint32_t sampleRate;
  uint64_t timestampNs;
  uint64_t alignmentTimestampNs;
  std::vector<float> samples;
  uint32_t sourceCount{1};
  float peak{};
};

class VpnDock final : public QWidget {
public:
  VpnDock()
  {
    debugTranscriptPreview_ = qEnvironmentVariable("VPN_OBS_DEBUG_TRANSCRIPT") == "1";
    setWindowTitle("VPN");
    auto *layout = new QVBoxLayout(this);
    status_ = new QLabel("Conecte sua conta VPN para começar.", this);
    status_->setWordWrap(true);
    layout->addWidget(status_);

    tabs_ = new QTabWidget(this);
    layout->addWidget(tabs_);

    auto *configPage = new QWidget(tabs_);
    auto *configLayout = new QVBoxLayout(configPage);
    auto *actions = new QHBoxLayout();
    connect_ = new QPushButton("Conectar conta VPN", configPage);
    disconnect_ = new QPushButton("Desconectar", configPage);
    disconnect_->setEnabled(false);
    actions->addWidget(connect_);
    actions->addWidget(disconnect_);
    configLayout->addLayout(actions);

    auto *autoLayout = new QHBoxLayout();
    autoStream_ = new QCheckBox("Ao iniciar live", configPage);
    autoRecord_ = new QCheckBox("Ao iniciar gravação", configPage);
    QSettings settings("VPN", "OBS Plugin");
    autoStream_->setChecked(settings.value("autoStream", false).toBool());
    autoRecord_->setChecked(settings.value("autoRecord", false).toBool());
    autoLayout->addWidget(autoStream_);
    autoLayout->addWidget(autoRecord_);
    configLayout->addLayout(autoLayout);
    configLayout->addWidget(new QLabel("Modelo local do Whisper", configPage));
    model_ = new QComboBox(configPage);
    model_->addItem("Base · equilibrado", "base");
    model_->addItem("Small · maior precisão e uso de CPU", "small");
    model_->addItem("Tiny · menor latência e precisão", "tiny");
    const auto savedModel = settings.value("whisperModel", "base").toString();
    const auto modelIndex = model_->findData(savedModel);
    model_->setCurrentIndex(modelIndex >= 0 ? modelIndex : 0);
    model_->setToolTip("Modelos maiores podem demorar mais para acompanhar o áudio ao vivo.");
    configLayout->addWidget(model_);
    configLayout->addStretch();
    tabs_->addTab(configPage, "Configuração");

    auto *audioPage = new QWidget(tabs_);
    auto *audioLayout = new QVBoxLayout(audioPage);
    audioLayout->addWidget(new QLabel("Fontes de áudio para detecção", audioPage));
    sources_ = new QListWidget(audioPage);
    audioLayout->addWidget(sources_);
    auto *audioActions = new QHBoxLayout();
    auto *refresh = new QPushButton("Atualizar fontes", audioPage);
    capture_ = new QPushButton("Iniciar detecção", audioPage);
    capture_->setEnabled(false);
    audioActions->addWidget(refresh);
    audioActions->addWidget(capture_);
    audioLayout->addLayout(audioActions);
    audioStatus_ = new QLabel("Aguardando o OBS carregar cenas e fontes de áudio…", audioPage);
    audioStatus_->setWordWrap(true);
    audioLayout->addWidget(audioStatus_);
    transcriptionPreview_ = new QLabel(
      debugTranscriptPreview_
        ? "Prévia local de transcrição ativa; o texto fica até a próxima transcrição ou parar a detecção."
        : "Prévia local de transcrição desativada.",
      audioPage);
    transcriptionPreview_->setWordWrap(true);
    audioLayout->addWidget(transcriptionPreview_);
    tabs_->addTab(audioPage, "Áudio");

    auto *triggerPage = new QWidget(tabs_);
    auto *triggerLayout = new QVBoxLayout(triggerPage);
    triggerLayout->addWidget(new QLabel("Frases-gatilho do canal conectado", triggerPage));
    triggerLayout->addWidget(new QLabel(
      "As frases são salvas no canal e recarregadas na detecção local.", triggerPage));
    phraseList_ = new QListWidget(triggerPage);
    triggerLayout->addWidget(phraseList_);
    auto *phraseActions = new QHBoxLayout();
    refreshPhrases_ = new QPushButton("Atualizar", triggerPage);
    phraseActions->addWidget(refreshPhrases_);
    triggerLayout->addLayout(phraseActions);
    auto *newPhraseLayout = new QHBoxLayout();
    newPhrase_ = new QLineEdit(triggerPage);
    newPhrase_->setMaxLength(200);
    newPhrase_->setPlaceholderText("Nova frase-gatilho");
    addPhrase_ = new QPushButton("Adicionar", triggerPage);
    addPhrase_->setEnabled(false);
    newPhraseLayout->addWidget(newPhrase_);
    newPhraseLayout->addWidget(addPhrase_);
    triggerLayout->addLayout(newPhraseLayout);
    auto *editPhraseLayout = new QHBoxLayout();
    editPhrase_ = new QLineEdit(triggerPage);
    editPhrase_->setMaxLength(200);
    editPhrase_->setPlaceholderText("Selecione uma frase para editar");
    phraseEnabled_ = new QCheckBox("Ativa", triggerPage);
    savePhrase_ = new QPushButton("Salvar alterações", triggerPage);
    savePhrase_->setEnabled(false);
    editPhraseLayout->addWidget(editPhrase_);
    editPhraseLayout->addWidget(phraseEnabled_);
    editPhraseLayout->addWidget(savePhrase_);
    triggerLayout->addLayout(editPhraseLayout);
    phraseStatus_ = new QLabel("Conecte a conta VPN para carregar as frases.", triggerPage);
    phraseStatus_->setWordWrap(true);
    triggerLayout->addWidget(phraseStatus_);
    tabs_->addTab(triggerPage, "Gatilhos");

    auto *activityPage = new QWidget(tabs_);
    auto *activityLayout = new QVBoxLayout(activityPage);
    detectionSummary_ = new QLabel("Trechos analisados: 0 · detecções: 0", activityPage);
    detectionSummary_->setWordWrap(true);
    activityLayout->addWidget(detectionSummary_);
    activityLog_ = new QPlainTextEdit(activityPage);
    activityLog_->setReadOnly(true);
    activityLog_->setMaximumBlockCount(100);
    activityLayout->addWidget(activityLog_);
    tabs_->addTab(activityPage, "Atividade");

    auto *scenePage = new QWidget(tabs_);
    auto *sceneLayout = new QVBoxLayout(scenePage);
    addScene_ = new QPushButton("Adicionar Fonte VPN à cena atual", scenePage);
    addScene_->setEnabled(false);
    sceneLayout->addWidget(addScene_);
    remote_ = new QCheckBox("Permitir troca de cenas pelo VPN", scenePage);
    remote_->setEnabled(false);
    sceneLayout->addWidget(remote_);
    auto *notice = new QLabel("Ao ativar, os nomes e IDs das cenas e a cena ativa ficam disponíveis na sua conta VPN.", scenePage);
    notice->setWordWrap(true);
    sceneLayout->addWidget(notice);
    remoteStatus_ = new QLabel("Controle remoto desligado.", scenePage);
    remoteStatus_->setWordWrap(true);
    sceneLayout->addWidget(remoteStatus_);
    sceneBridge_ = new QProcess(this);
    sceneTimer_ = new QTimer(this);
    sceneTimer_->setInterval(1000);
    connect(sceneTimer_, &QTimer::timeout, this, [this] { reportScenes(); });
    connect(remote_, &QCheckBox::toggled, this, [this](bool enabled) {
      if (!enabled) {
        sceneTimer_->stop();
        remoteStatus_->setText("Controle remoto desligado.");
        if (sceneBridge_->state() != QProcess::NotRunning) {
          remote_->setEnabled(false);
          sceneBridge_->closeWriteChannel();
        }
        return;
      }
      sceneInstance_ = QUuid::createUuid().toString(QUuid::WithoutBraces);
      scenePending_ = false;
      remoteStatus_->setText("Conectando controle remoto…");
      auto environment = QProcessEnvironment::systemEnvironment();
      environment.insert("VPN_REMEMBER_SESSION", "1");
      sceneBridge_->setProcessEnvironment(environment);
      sceneBridge_->start(agentPython(), {"-X", "utf8", "-m", "vpn_obs_agent", "--scene-bridge"});
    });
    connect(sceneBridge_, &QProcess::started, this, [this] {
      if (!remote_->isChecked()) return;
      sceneTimer_->start();
      reportScenes();
    });
    connect(sceneBridge_, &QProcess::readyReadStandardOutput, this, [this] { receiveSceneCommand(); });
    connect(sceneBridge_, &QProcess::finished, this, [this](int, QProcess::ExitStatus) {
      const bool unexpected = remote_->isChecked();
      remote_->setChecked(false);
      remote_->setEnabled(triggerSessionAvailable_);
      if (unexpected) remoteStatus_->setText("Controle interrompido. Confira o pareamento.");
    });
    connect(sceneBridge_, &QProcess::errorOccurred, this, [this](QProcess::ProcessError error) {
      if (error == QProcess::FailedToStart) {
        remote_->setChecked(false);
        remoteStatus_->setText("Não foi possível iniciar o controle remoto.");
      }
    });
    sceneLayout->addStretch();
    tabs_->addTab(scenePage, "Cenas");

    connect(autoStream_, &QCheckBox::toggled, this, [this](bool checked) {
      QSettings("VPN", "OBS Plugin").setValue("autoStream", checked);
      syncAutoCapture();
    });
    connect(autoRecord_, &QCheckBox::toggled, this, [this](bool checked) {
      QSettings("VPN", "OBS Plugin").setValue("autoRecord", checked);
      syncAutoCapture();
    });
    connect(model_, &QComboBox::currentIndexChanged, this, [this](int) {
      QSettings("VPN", "OBS Plugin").setValue("whisperModel", model_->currentData().toString());
    });

    process_ = new QProcess(this);
    phraseProcess_ = new QProcess(this);
    connect(connect_, &QPushButton::clicked, this, [this] { startBridge(); });
    connect(capture_, &QPushButton::clicked, this, [this] { toggleCapture(); });
    connect(disconnect_, &QPushButton::clicked, this, [this] { disconnectVpn(); });
    connect(refresh, &QPushButton::clicked, this, [this] { refreshSources(); });
    connect(addScene_, &QPushButton::clicked, this, [this] { addOverlayScene(); });
    connect(refreshPhrases_, &QPushButton::clicked, this, [this] { runPhraseCommand("list"); });
    connect(addPhrase_, &QPushButton::clicked, this, [this] {
      runPhraseCommand("create", {}, newPhrase_->text().trimmed());
    });
    connect(savePhrase_, &QPushButton::clicked, this, [this] {
      auto *item = phraseList_->currentItem();
      if (!item) return;
      const bool textChanged = editPhrase_->text().trimmed() != item->data(Qt::UserRole + 1).toString();
      const bool enabledChanged = phraseEnabled_->isChecked() != item->data(Qt::UserRole + 2).toBool();
      runPhraseCommand(
        "update",
        item->data(Qt::UserRole).toString(),
        editPhrase_->text().trimmed(),
        phraseEnabled_->isChecked(),
        textChanged,
        enabledChanged);
    });
    connect(phraseList_, &QListWidget::currentItemChanged, this,
      [this](QListWidgetItem *, QListWidgetItem *) { selectTriggerPhrase(); });
    connect(newPhrase_, &QLineEdit::textChanged, this, [this] { updatePhraseControls(); });
    connect(editPhrase_, &QLineEdit::textChanged, this, [this] { updatePhraseControls(); });
    connect(phraseEnabled_, &QCheckBox::toggled, this, [this] { updatePhraseControls(); });
    connect(phraseProcess_, &QProcess::finished, this, [this](int exitCode, QProcess::ExitStatus) {
      handlePhraseCommandFinished(exitCode);
    });
    connect(phraseProcess_, &QProcess::errorOccurred, this, [this](QProcess::ProcessError error) {
      if (error != QProcess::FailedToStart) return;
      phraseCommandInFlight_ = false;
      phraseStatus_->setText("Não foi possível iniciar a operação de frases-gatilho.");
      updatePhraseControls();
    });
    connect(sources_, &QListWidget::itemChanged, this, [this] { syncSourceCallbacks(); });
    connect(sources_, &QListWidget::itemChanged, this, [this] { saveSources(); });
    connect(process_, &QProcess::readyReadStandardOutput, this, [this] { readBridgeOutput(); });
    connect(process_, &QProcess::readyReadStandardError, this, [this] {
      const auto diagnostic = QString::fromUtf8(process_->readAllStandardError()).trimmed();
      if (!diagnostic.isEmpty()) {
        logActivity("worker.stderr", diagnostic.left(500));
      }
    });
    connect(process_, &QProcess::errorOccurred, this, [this](QProcess::ProcessError error) {
      const auto message = process_->errorString();
      logActivity("worker.process_error", message);
      if (error == QProcess::FailedToStart) {
        status_->setText("Não foi possível iniciar o agente local: " + message);
        connect_->setEnabled(true);
        model_->setEnabled(true);
      }
    });
    connect(process_, &QProcess::finished, this, [this](int exitCode, QProcess::ExitStatus exitStatus) {
      stopCapture();
      const bool sessionAvailable = triggerSessionAvailable_;
      paired_ = sessionAvailable;
      capture_->setEnabled(false);
      model_->setEnabled(true);
      const auto result = exitStatus == QProcess::CrashExit
        ? QString("Agente local encerrou inesperadamente (código %1).").arg(exitCode)
        : QString("Agente local encerrou (código %1).").arg(exitCode);
      logActivity("worker.finished", result);
      if (restartAfterPhraseCommand_) {
        restartAfterPhraseCommand_ = false;
        paired_ = false;
        status_->setText("Frases salvas. Reiniciando a detecção com a configuração atualizada…");
        QTimer::singleShot(0, this, [this] { startBridge(); });
      } else {
        connect_->setText(sessionAvailable ? "Reiniciar agente local" : "Conectar conta VPN");
        connect_->setEnabled(!phraseCommandInFlight_);
        disconnect_->setEnabled(sessionAvailable);
        updatePhraseControls();
        status_->setText(exitCode == 0 ? result : result + " Consulte a atividade recente.");
      }
    });

    flushTimer_ = new QTimer(this);
    flushTimer_->setInterval(30);
    connect(flushTimer_, &QTimer::timeout, this, [this] { flushAudio(); });
    flushTimer_->start();
    logActivity("plugin.ready", "Plugin VPN carregado no OBS.");
  }

  ~VpnDock() override
  {
    capturing_.store(false);
    QObject::disconnect(sceneBridge_, nullptr, this, nullptr);
    sceneTimer_->stop();
    if (sceneBridge_->state() != QProcess::NotRunning) {
      sceneBridge_->closeWriteChannel();
      if (!sceneBridge_->waitForFinished(1500)) {
        sceneBridge_->kill();
        sceneBridge_->waitForFinished(1000);
      }
    }
    QObject::disconnect(process_, nullptr, this, nullptr);
    QObject::disconnect(phraseProcess_, nullptr, this, nullptr);
    if (flushTimer_) flushTimer_->stop();
    detachSources();
    {
      std::lock_guard<std::mutex> lock(audioMutex_);
      audioQueue_.clear();
    }
    if (process_->state() != QProcess::NotRunning) {
      process_->closeWriteChannel();
      if (!process_->waitForFinished(1500)) {
        process_->kill();
        process_->waitForFinished(1000);
      }
    }
    if (phraseProcess_->state() != QProcess::NotRunning) {
      phraseProcess_->kill();
      phraseProcess_->waitForFinished(1000);
    }
  }

  void handleObsEvent(enum obs_frontend_event event)
  {
    if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGING || event == OBS_FRONTEND_EVENT_EXIT)
      remote_->setChecked(false);
    if (event == OBS_FRONTEND_EVENT_FINISHED_LOADING ||
        event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED ||
        event == OBS_FRONTEND_EVENT_SCENE_LIST_CHANGED) {
      scheduleSourceRefresh();
    }
    if (event == OBS_FRONTEND_EVENT_STREAMING_STARTED || event == OBS_FRONTEND_EVENT_RECORDING_STARTED ||
        event == OBS_FRONTEND_EVENT_STREAMING_STOPPED || event == OBS_FRONTEND_EVENT_RECORDING_STOPPED)
      syncAutoCapture();
  }

private:
  void updateDetectionSummary()
  {
    QString summary = QString("Trechos analisados: %1 · detecções: %2")
      .arg(analyzedChunks_)
      .arg(detectionCount_);
    if (totalAudioSeconds_ > 0.0) {
      const auto averageInferenceFactor = totalInferenceSeconds_ / totalAudioSeconds_;
      const auto averageProcessingFactor = totalProcessingSeconds_ / totalAudioSeconds_;
      summary += QString(" · modelo %1 · Whisper %2× médio (%3× último) · processamento %4× médio · fala: %5 segmentos/%6 caracteres")
        .arg(lastModel_)
        .arg(averageInferenceFactor, 0, 'f', 2)
        .arg(lastInferenceRealTimeFactor_, 0, 'f', 2)
        .arg(averageProcessingFactor, 0, 'f', 2)
        .arg(transcribedSegments_)
        .arg(transcriptCharacters_);
      summary += QString(" · frases: texto %1 / palavras %2 · fallback temporal %3")
        .arg(textPhraseMatches_)
        .arg(wordTimestampPhraseMatches_)
        .arg(wordTimestampFallbacks_);
      summary += QString(" · atraso da análise %1 s").arg(lastAudioAgeSeconds_, 0, 'f', 1);
    }
    if (lastAnalyzedAt_.isValid()) summary += " · última análise às " + lastAnalyzedAt_.toString("HH:mm:ss");
    if (lastDetectionAt_.isValid()) summary += " · última detecção às " + lastDetectionAt_.toString("HH:mm:ss");
    detectionSummary_->setText(summary);
  }

  void logActivity(const QString &eventCode, const QString &message)
  {
    if (!activityLog_) return;
    const auto detail = message.simplified().left(500);
    const auto timestamp = QDateTime::currentDateTime().toString("HH:mm:ss");
    activityLog_->appendPlainText(timestamp + " [" + eventCode + "] " + detail);
  }

  static bool enumerateSource(void *param, obs_source_t *source)
  {
    auto *self = static_cast<VpnDock *>(param);
    if (!(obs_source_get_output_flags(source) & OBS_SOURCE_AUDIO)) return true;
    const char *name = obs_source_get_name(source);
    const char *uuid = obs_source_get_uuid(source);
    auto *item = new QListWidgetItem(QString::fromUtf8(name), self->sources_);
    item->setData(Qt::UserRole, QString::fromUtf8(uuid));
    item->setFlags(item->flags() | Qt::ItemIsUserCheckable);
    item->setCheckState(Qt::Unchecked);
    return true;
  }

  void refreshSources()
  {
    QStringList selected;
    for (int i = 0; i < sources_->count(); ++i)
      if (sources_->item(i)->checkState() == Qt::Checked)
        selected << sources_->item(i)->data(Qt::UserRole).toString();
    if (selected.isEmpty()) selected = QSettings("VPN", "OBS Plugin").value("sourceIds").toStringList();
    detachSources();
    sources_->blockSignals(true);
    sources_->clear();
    obs_enum_sources(enumerateSource, this);
    for (int i = 0; i < sources_->count(); ++i) {
      auto *item = sources_->item(i);
      if (selected.contains(item->data(Qt::UserRole).toString()))
        item->setCheckState(Qt::Checked);
    }
    sources_->blockSignals(false);
    syncSourceCallbacks();
    int selectedCount = 0;
    for (int i = 0; i < sources_->count(); ++i)
      if (sources_->item(i)->checkState() == Qt::Checked) ++selectedCount;
    blog(LOG_INFO, "VPN OBS audio sources refreshed: %d listed, %d selected",
      sources_->count(), selectedCount);
    if (!capturing_.load()) {
      audioStatus_->setText(sources_->count() == 0
        ? "Nenhuma fonte de áudio encontrada nas cenas carregadas do OBS."
        : QString("Fontes carregadas: %1 · selecionadas: %2.")
            .arg(sources_->count())
            .arg(selectedCount));
    }
  }

  void scheduleSourceRefresh()
  {
    if (sourceRefreshPending_) return;
    sourceRefreshPending_ = true;
    QTimer::singleShot(0, this, [this] {
      sourceRefreshPending_ = false;
      refreshSources();
    });
  }

  void saveSources()
  {
    QStringList selected;
    for (int i = 0; i < sources_->count(); ++i)
      if (sources_->item(i)->checkState() == Qt::Checked)
        selected << sources_->item(i)->data(Qt::UserRole).toString();
    QSettings("VPN", "OBS Plugin").setValue("sourceIds", selected);
  }

  static void captureAudio(void *param, obs_source_t *, const audio_data *audio, bool muted)
  {
    auto *self = static_cast<VpnDock *>(param);
    if (muted || !self->capturing_.load() || !audio || !audio->data[0] || !audio->frames) return;
    obs_audio_info info{};
    if (!obs_get_audio_info(&info) || !info.samples_per_sec) return;
    const auto capturedAtNs = uint64_t(std::chrono::duration_cast<std::chrono::nanoseconds>(
      std::chrono::system_clock::now().time_since_epoch()).count());
    AudioBlock block{info.samples_per_sec, capturedAtNs, audio->timestamp, {}, 1, 0.0f};
    const uint32_t channels = get_audio_channels(info.speakers);
    block.samples.resize(audio->frames);
    for (uint32_t frame = 0; frame < audio->frames; ++frame) {
      float sample = 0.0f;
      uint32_t count = 0;
      for (uint32_t channel = 0; channel < channels && channel < MAX_AV_PLANES; ++channel) {
        if (!audio->data[channel]) continue;
        sample += reinterpret_cast<const float *>(audio->data[channel])[frame];
        ++count;
      }
      block.samples[frame] = count ? sample / float(count) : 0.0f;
      block.peak = std::max(block.peak, std::abs(block.samples[frame]));
    }
    std::lock_guard<std::mutex> lock(self->audioMutex_);
    if (audio->timestamp == 0) ++self->audioBlocksWithoutTimestamp_;
    auto matchingBlock = self->audioQueue_.end();
    uint64_t smallestDeltaNs = 12000001;
    for (auto it = self->audioQueue_.begin(); it != self->audioQueue_.end(); ++it) {
      if ((it->alignmentTimestampNs == 0) != (block.alignmentTimestampNs == 0)) continue;
      const auto existingTimestampNs = it->alignmentTimestampNs != 0
        ? it->alignmentTimestampNs : it->timestampNs;
      const auto incomingTimestampNs = block.alignmentTimestampNs != 0
        ? block.alignmentTimestampNs : block.timestampNs;
      const uint64_t delta = existingTimestampNs > incomingTimestampNs
        ? existingTimestampNs - incomingTimestampNs : incomingTimestampNs - existingTimestampNs;
      if (delta > 12000000 || it->sampleRate != block.sampleRate ||
          it->samples.size() != block.samples.size())
        continue;
      if (delta < smallestDeltaNs) {
        smallestDeltaNs = delta;
        matchingBlock = it;
      }
    }
    if (matchingBlock != self->audioQueue_.end()) {
      const float oldWeight = float(matchingBlock->sourceCount);
      const float newWeight = oldWeight + 1.0f;
      for (size_t i = 0; i < matchingBlock->samples.size(); ++i)
        matchingBlock->samples[i] =
          (matchingBlock->samples[i] * oldWeight + block.samples[i]) / newWeight;
      matchingBlock->peak = std::max(matchingBlock->peak, block.peak);
      matchingBlock->sourceCount += 1;
      matchingBlock->timestampNs = std::max(matchingBlock->timestampNs, block.timestampNs);
      if (matchingBlock->alignmentTimestampNs != 0)
        matchingBlock->alignmentTimestampNs =
          std::max(matchingBlock->alignmentTimestampNs, block.alignmentTimestampNs);
      ++self->audioBlocksMerged_;
      self->audioMergeDeltaTotalNs_ += smallestDeltaNs;
      self->audioMergeDeltaMaxNs_ = std::max(self->audioMergeDeltaMaxNs_, smallestDeltaNs);
      return;
    }
    ++self->audioBlocksSeparate_;
    while (self->audioQueue_.size() >= 20) {
      self->audioQueue_.pop_front();
      ++self->audioQueueEvictions_;
    }
    self->audioQueue_.push_back(std::move(block));
  }

  void detachSources()
  {
    for (auto *source : attached_) {
      obs_source_remove_audio_capture_callback(source, captureAudio, this);
      obs_source_release(source);
    }
    attached_.clear();
  }

  void syncSourceCallbacks()
  {
    detachSources();
    if (!capturing_.load()) return;
    for (int i = 0; i < sources_->count(); ++i) {
      auto *item = sources_->item(i);
      if (item->checkState() != Qt::Checked) continue;
      const auto uuid = item->data(Qt::UserRole).toString().toUtf8();
      obs_source_t *source = obs_get_source_by_uuid(uuid.constData());
      if (source) {
        attached_.push_back(source);
        obs_source_add_audio_capture_callback(source, captureAudio, this);
      }
    }
  }

  void updatePhraseControls()
  {
    const bool editable = triggerSessionAvailable_ && !phraseCommandInFlight_ && !capturing_.load();
    const auto *item = phraseList_->currentItem();
    const bool hasSelection = item != nullptr;
    refreshPhrases_->setEnabled(editable);
    newPhrase_->setEnabled(editable);
    addPhrase_->setEnabled(editable && !newPhrase_->text().trimmed().isEmpty());
    editPhrase_->setEnabled(editable && hasSelection);
    phraseEnabled_->setEnabled(editable && hasSelection);
    const bool changed = hasSelection &&
      (editPhrase_->text().trimmed() != item->data(Qt::UserRole + 1).toString() ||
       phraseEnabled_->isChecked() != item->data(Qt::UserRole + 2).toBool());
    savePhrase_->setEnabled(editable && changed);
    connect_->setEnabled(!phraseCommandInFlight_ && process_->state() == QProcess::NotRunning);
    disconnect_->setEnabled(!phraseCommandInFlight_ && triggerSessionAvailable_);
  }

  void selectTriggerPhrase()
  {
    auto *item = phraseList_->currentItem();
    editPhrase_->blockSignals(true);
    phraseEnabled_->blockSignals(true);
    if (item) {
      editPhrase_->setText(item->data(Qt::UserRole + 1).toString());
      phraseEnabled_->setChecked(item->data(Qt::UserRole + 2).toBool());
    } else {
      editPhrase_->clear();
      phraseEnabled_->setChecked(false);
    }
    editPhrase_->blockSignals(false);
    phraseEnabled_->blockSignals(false);
    updatePhraseControls();
  }

  void populateTriggerPhrases(const QJsonArray &phrases)
  {
    QString selectedId;
    if (auto *selected = phraseList_->currentItem())
      selectedId = selected->data(Qt::UserRole).toString();
    phraseList_->clear();
    activePhraseCount_ = 0;
    QListWidgetItem *selectedItem = nullptr;
    for (const auto value : phrases) {
      const auto phrase = value.toObject();
      const auto id = phrase.value("id").toString();
      const auto text = phrase.value("text").toString();
      if (id.isEmpty() || text.isEmpty()) continue;
      const bool enabled = phrase.value("enabled").toBool();
      const auto version = phrase.value("version").toInt();
      if (enabled) ++activePhraseCount_;
      auto *item = new QListWidgetItem(
        QString("%1 · v%2 · %3").arg(enabled ? "Ativa" : "Inativa").arg(version).arg(text),
        phraseList_);
      item->setData(Qt::UserRole, id);
      item->setData(Qt::UserRole + 1, text);
      item->setData(Qt::UserRole + 2, enabled);
      item->setData(Qt::UserRole + 3, version);
      if (id == selectedId) selectedItem = item;
    }
    if (!selectedItem && phraseList_->count() > 0) selectedItem = phraseList_->item(0);
    phraseList_->setCurrentItem(selectedItem);
    if (!selectedItem) selectTriggerPhrase();
    phraseStatus_->setText(QString("%1 frases configuradas · %2 ativas.")
      .arg(phraseList_->count())
      .arg(activePhraseCount_));
    capture_->setEnabled(paired_ && activePhraseCount_ > 0 && process_->state() != QProcess::NotRunning);
    updatePhraseControls();
  }

  void runPhraseCommand(
    const QString &operation,
    const QString &phraseId = {},
    const QString &phraseText = {},
    bool enabled = true,
    bool sendText = true,
    bool sendEnabled = true)
  {
    if (!triggerSessionAvailable_ || phraseCommandInFlight_ || capturing_.load()) return;
    if (operation == "create" && phraseText.trimmed().isEmpty()) {
      phraseStatus_->setText("Escreva uma frase com até 200 caracteres.");
      return;
    }
    phraseCommandInFlight_ = true;
    updatePhraseControls();
    phraseStatus_->setText(operation == "list" ? "Atualizando frases…" : "Salvando frases…");

    const auto python = agentPython();
    if (!QFileInfo::exists(python)) {
      phraseCommandInFlight_ = false;
      phraseStatus_->setText("Python local não encontrado. Reinstale o agente OBS.");
      updatePhraseControls();
      return;
    }
    QStringList arguments{"-X", "utf8", "-m", "vpn_obs_agent", "--phrase-operation", operation};
    if (!phraseId.isEmpty()) arguments << "--phrase-id" << phraseId;
    if (operation == "create" || (operation == "update" && sendText))
      arguments << "--phrase-text" << phraseText.trimmed();
    if (operation == "update" && sendEnabled)
      arguments << "--phrase-enabled" << (enabled ? "true" : "false");
    auto environment = QProcessEnvironment::systemEnvironment();
    environment.insert("VPN_REMEMBER_SESSION", "1");
    phraseProcess_->setProcessEnvironment(environment);
    phraseProcess_->setProgram(python);
    phraseProcess_->setArguments(arguments);
    phraseProcess_->start();
  }

  void handlePhraseCommandFinished(int exitCode)
  {
    const auto output = phraseProcess_->readAllStandardOutput();
    phraseCommandInFlight_ = false;
    QJsonParseError parseError{};
    const auto document = QJsonDocument::fromJson(output.trimmed(), &parseError);
    bool changed = false;
    bool reloadAgent = false;
    bool receivedEvent = false;
    if (parseError.error == QJsonParseError::NoError && document.isObject()) {
      const auto event = document.object();
      const auto type = event.value("type").toString();
      if (type == "trigger_phrases") {
        receivedEvent = true;
        populateTriggerPhrases(event.value("phrases").toArray());
        changed = event.value("changed").toBool();
        reloadAgent = event.value("reloadAgent").toBool();
        if (changed) newPhrase_->clear();
      } else if (type == "trigger_phrases_error") {
        receivedEvent = true;
        changed = event.value("changed").toBool();
        reloadAgent = changed;
        phraseStatus_->setText(event.value("message").toString("Não foi possível acessar as frases-gatilho."));
      }
    }
    if (exitCode != 0 && !receivedEvent)
      phraseStatus_->setText("Não foi possível carregar ou salvar as frases-gatilho.");
    if (reloadAgent) {
      capture_->setEnabled(false);
      if (changed && !document.object().contains("phrases"))
        phraseStatus_->setText("Alteração salva, mas a lista não atualizou. Recarregando o agente…");
      else
        phraseStatus_->setText("Frases atualizadas. Recarregando o agente local…");
      if (process_->state() != QProcess::NotRunning) {
        restartAfterPhraseCommand_ = true;
        paired_ = false;
        process_->closeWriteChannel();
      } else {
        paired_ = false;
        startBridge();
      }
    } else if (process_->state() == QProcess::NotRunning && triggerSessionAvailable_) {
      startBridge();
    } else {
      syncAutoCapture();
    }
    updatePhraseControls();
  }

  void startBridge()
  {
    if (process_->state() != QProcess::NotRunning) return;
    const auto python = agentPython();
    if (!QFileInfo::exists(python)) {
      status_->setText("Reinstale o plugin VPN para recuperar o agente local.");
      logActivity("worker.missing", "Python local não encontrado; reinstale o agente OBS.");
      return;
    }
    paired_ = false;
    triggerSessionAvailable_ = false;
    updatePhraseControls();
    status_->setText("Iniciando agente local…");
    logActivity("worker.starting", "Iniciando o agente local.");
    process_->setProgram(python);
    process_->setArguments({"-X", "utf8", "-m", "vpn_obs_agent", "--model", model_->currentData().toString()});
    process_->setProcessChannelMode(QProcess::SeparateChannels);
    auto environment = QProcessEnvironment::systemEnvironment();
    environment.insert("VPN_REMEMBER_SESSION", "1");
    process_->setProcessEnvironment(environment);
    process_->start();
    if (!process_->waitForStarted(3000)) {
      status_->setText("Não foi possível iniciar o serviço local de transcrição.");
      model_->setEnabled(true);
      logActivity("worker.start_failed", process_->errorString());
      return;
    }
    connect_->setEnabled(false);
    model_->setEnabled(false);
    disconnect_->setEnabled(true);
    status_->setText("Agente local iniciado; aguardando resposta…");
    logActivity("worker.started", "Agente local iniciado; aguardando pareamento ou sessão salva.");
    updatePhraseControls();
  }

  void disconnectVpn()
  {
    if (phraseCommandInFlight_) return;
    remote_->setChecked(false);
    stopCapture();
    if (process_->state() != QProcess::NotRunning) {
      process_->closeWriteChannel();
      if (!process_->waitForFinished(2500)) {
        process_->kill();
        process_->waitForFinished(1000);
      }
    }
    const auto python = agentPython();
    int revokeExitCode = -1;
    if (QFileInfo::exists(python))
      revokeExitCode = QProcess::execute(python, {"-X", "utf8", "-m", "vpn_obs_agent", "--revoke-session"});
    paired_ = false;
    triggerSessionAvailable_ = false;
    autoStarted_ = false;
    connect_->setText("Conectar conta VPN");
    connect_->setEnabled(true);
    capture_->setEnabled(false);
    disconnect_->setEnabled(false);
    sourceUrl_.clear();
    remote_->setEnabled(false);
    addScene_->setEnabled(false);
    populateTriggerPhrases({});
    phraseStatus_->setText("Conecte a conta VPN para carregar as frases.");
    updatePhraseControls();
    if (revokeExitCode == 0) {
      status_->setText("Conta VPN desconectada; credencial OBS revogada no Sentry.");
      logActivity("account.disconnected", "Credencial local revogada no Sentry.");
    } else {
      status_->setText("Conta desconectada localmente; o Sentry não confirmou a revogação.");
      logActivity("account.revoke_failed", "Falha ao confirmar a revogação da credencial no Sentry.");
    }
  }

  void readBridgeOutput()
  {
    outputBuffer_ += process_->readAllStandardOutput();
    while (outputBuffer_.contains('\n')) {
      const auto line = outputBuffer_.left(outputBuffer_.indexOf('\n')).trimmed();
      outputBuffer_.remove(0, outputBuffer_.indexOf('\n') + 1);
      QJsonParseError parseError{};
      const auto document = QJsonDocument::fromJson(line, &parseError);
      if (parseError.error != QJsonParseError::NoError || !document.isObject()) {
        logActivity("worker.protocol_error", "Mensagem inválida recebida do agente local.");
        continue;
      }
      const auto event = document.object();
      const auto type = event.value("type").toString();
      if (type == "pairing_ready") {
        QUrl url(event.value("url").toString() + "/monitor/agente/conectar");
        auto query = QUrlQuery();
        query.addQueryItem("port", event.value("port").toVariant().toString());
        query.addQueryItem("state", event.value("state").toString());
        url.setQuery(query);
        QDesktopServices::openUrl(url);
        status_->setText("Fluxo aberto no navegador. Confirme sua conta e o canal Twitch.");
        logActivity("pairing.ready", "Fluxo seguro aberto no navegador.");
      } else if (type == "paired") {
        paired_ = true;
        triggerSessionAvailable_ = true;
        disconnect_->setEnabled(true);
        connect_->setText("Conta VPN conectada");
        connect_->setEnabled(false);
        status_->setText("Conta conectada. Escolha as fontes e habilite a detecção.");
        populateTriggerPhrases(event.value("triggerPhrases").toArray());
        sourceUrl_ = event.value("overlays").toArray().at(0).toObject().value("url").toString();
        addScene_->setEnabled(!sourceUrl_.isEmpty());
        remote_->setEnabled(true);
        logActivity("account.paired", "Conta conectada.");
        syncAutoCapture();
      } else if (type == "active_phrases") {
        const auto count = event.value("phrases").toArray().size();
        activePhraseCount_ = count;
        capture_->setEnabled(count > 0);
        updatePhraseControls();
        status_->setText("Detecção pronta · " + QString::number(count) + " frases ativas.");
        logActivity("detection.ready", QString("Detecção preparada com %1 frases ativas.").arg(count));
      } else if (type == "model_loading") {
        const auto message = event.value("message").toString();
        status_->setText(message);
        logActivity("whisper.loading", message);
      } else if (type == "model_ready") {
        const auto message = event.value("message").toString();
        status_->setText(message);
        logActivity("whisper.ready", message);
      } else if (type == "audio_startup_overrun") {
        const auto seconds = event.value("seconds").toDouble();
        const auto droppedBlocks = event.value("droppedBlocks").toInt();
        const auto detail = QString("Durante a inicialização, a fila descartou %1 blocos (%2 s); esse trecho não será detectado.")
          .arg(droppedBlocks)
          .arg(seconds, 0, 'f', 1);
        status_->setText(detail);
        logActivity("audio.startup_overrun", detail);
      } else if (type == "audio_overrun") {
        const auto seconds = event.value("seconds").toDouble();
        const auto droppedBlocks = event.value("droppedBlocks").toInt();
        const auto detail = QString("Fila do agente descartou %1 blocos (%2 s); frases nesse intervalo podem não ser detectadas.")
          .arg(droppedBlocks)
          .arg(seconds, 0, 'f', 1);
        status_->setText(detail);
        logActivity("audio.overrun", detail);
      } else if (type == "transcription_preview") {
        if (debugTranscriptPreview_ && transcriptionPreview_) {
          const auto text = event.value("text").toString().simplified();
          transcriptionPreview_->setText(
            text.isEmpty() ? "Whisper não reconheceu fala nesta janela."
              : "Whisper reconheceu (somente local): " + text.left(400));
        }
      } else if (type == "transcription_processed") {
        ++analyzedChunks_;
        lastModel_ = event.value("model").toString();
        const auto audioSeconds = event.value("audioSeconds").toDouble();
        const auto inferenceSeconds = event.value("inferenceSeconds").toDouble();
        const auto processingSeconds = event.value("processingSeconds").toDouble();
        lastAudioAgeSeconds_ = event.value("audioAgeSeconds").toDouble();
        transcribedSegments_ += event.value("transcribedSegments").toInt();
        transcriptCharacters_ += event.value("transcriptCharacters").toInt();
        textPhraseMatches_ += event.value("textPhraseMatches").toInt();
        wordTimestampPhraseMatches_ += event.value("wordTimestampPhraseMatches").toInt();
        wordTimestampFallbacks_ += event.value("wordTimestampFallbacks").toInt();
        if (audioSeconds > 0.0 && inferenceSeconds >= 0.0 && processingSeconds >= 0.0) {
          lastInferenceRealTimeFactor_ = inferenceSeconds / audioSeconds;
          lastProcessingRealTimeFactor_ = processingSeconds / audioSeconds;
          totalAudioSeconds_ += audioSeconds;
          totalInferenceSeconds_ += inferenceSeconds;
          totalProcessingSeconds_ += processingSeconds;
        }
        lastAnalyzedAt_ = QDateTime::currentDateTime();
        updateDetectionSummary();
        status_->setText(QString("Áudio analisado: %1 trechos · %2 detecções · Whisper %3× / processamento %4× · %5 segmentos de fala · atraso %6 s.")
          .arg(analyzedChunks_)
          .arg(detectionCount_)
          .arg(lastInferenceRealTimeFactor_, 0, 'f', 2)
          .arg(lastProcessingRealTimeFactor_, 0, 'f', 2)
          .arg(transcribedSegments_)
          .arg(lastAudioAgeSeconds_, 0, 'f', 1));
      } else if (type == "error" || type == "warning") {
        const auto message = event.value("message").toString();
        status_->setText(message);
        logActivity(type == "error" ? "worker.error" : "worker.warning", message);
      } else if (type == "trigger_matched") {
        QStringList phrases;
        for (const auto phrase : event.value("phrases").toArray()) phrases << phrase.toString();
        status_->setText("Gatilho detectado: " + phrases.join(", "));
        ++detectionCount_;
        lastDetectionAt_ = QDateTime::currentDateTime();
        updateDetectionSummary();
        logActivity("detection.triggered", "Gatilho detectado.");
      } else if (type == "clip_requested") {
        status_->setText("Pedido de clip enviado ao Sentry.");
        logActivity("clip.requested", "Pedido de clip enviado ao Sentry.");
      } else if (type == "clip_request_failed") {
        const auto code = event.value("code").toString();
        const auto detail = code.isEmpty() ? QString() : " (" + code + ")";
        status_->setText("Gatilho detectado, mas não foi possível solicitar o clip." + detail);
        logActivity("clip.failed", "Falha ao solicitar clip" + detail + ".");
      } else if (event.value("type").toString().isEmpty() && event.contains("phrases")) {
        QStringList phrases;
        for (const auto phrase : event.value("phrases").toArray()) phrases << phrase.toString();
        status_->setText("Gatilho: " + phrases.join(", "));
        ++detectionCount_;
        lastDetectionAt_ = QDateTime::currentDateTime();
        updateDetectionSummary();
        logActivity("detection.triggered", "Gatilho detectado.");
      } else if (!type.isEmpty()) {
        logActivity("worker." + type, "Evento recebido do agente local.");
      }
    }
  }

  void toggleCapture()
  {
    if (capturing_.load()) {
      stopCapture();
      return;
    }
    if (process_->state() == QProcess::NotRunning) {
      status_->setText("Conecte a conta VPN primeiro.");
      logActivity("capture.unavailable", "Detecção não iniciada: agente local desconectado.");
      return;
    }
    beginCapture();
  }

  void beginCapture()
  {
    if (phraseCommandInFlight_ || restartAfterPhraseCommand_) return;
    if (!paired_ || process_->state() == QProcess::NotRunning) return;
    if (activePhraseCount_ == 0) {
      status_->setText("Adicione ou ative uma frase na aba Gatilhos antes de iniciar a detecção.");
      return;
    }
    int selectedCount = 0;
    for (int i = 0; i < sources_->count(); ++i)
      if (sources_->item(i)->checkState() == Qt::Checked) ++selectedCount;
    if (!selectedCount) {
      status_->setText("Selecione ao menos uma fonte de áudio do OBS.");
      logActivity("capture.no_source", "Detecção não iniciada: nenhuma fonte de áudio selecionada.");
      return;
    }
    capturing_.store(true);
    updatePhraseControls();
    capture_->setText("Parar detecção");
    captureStartedAt_ = std::chrono::steady_clock::now();
    lastAudioAt_ = {};
    lastAudioStatusUpdate_ = {};
    audioHasData_ = false;
    audioEverReceived_ = false;
    audioNoSignalLogged_ = false;
    audioBacklogged_ = false;
    audioBlocksForwarded_ = 0;
    analyzedChunks_ = 0;
    detectionCount_ = 0;
    lastInferenceRealTimeFactor_ = 0.0;
    lastProcessingRealTimeFactor_ = 0.0;
    lastAudioAgeSeconds_ = 0.0;
    totalAudioSeconds_ = 0.0;
    totalInferenceSeconds_ = 0.0;
    totalProcessingSeconds_ = 0.0;
    transcribedSegments_ = 0;
    transcriptCharacters_ = 0;
    textPhraseMatches_ = 0;
    wordTimestampPhraseMatches_ = 0;
    wordTimestampFallbacks_ = 0;
    lastModel_.clear();
    lastAnalyzedAt_ = {};
    lastDetectionAt_ = {};
    {
      std::lock_guard<std::mutex> lock(audioMutex_);
      audioQueue_.clear();
      audioBlocksMerged_ = 0;
      audioBlocksSeparate_ = 0;
      audioBlocksWithoutTimestamp_ = 0;
      audioQueueEvictions_ = 0;
      audioMergeDeltaTotalNs_ = 0;
      audioMergeDeltaMaxNs_ = 0;
    }
    updateDetectionSummary();
    syncSourceCallbacks();
    if (attached_.empty()) {
      capturing_.store(false);
      capture_->setText("Iniciar detecção");
      updatePhraseControls();
      status_->setText("Não foi possível conectar às fontes de áudio selecionadas.");
      audioStatus_->setText("Áudio: nenhuma fonte selecionada está disponível.");
      logActivity("capture.attach_failed", "Nenhuma fonte de áudio selecionada pôde ser conectada.");
      return;
    }
    status_->setText("Capturando somente as fontes OBS selecionadas.");
    audioStatus_->setText("Áudio: aguardando blocos das fontes selecionadas…");
    logActivity(
      "capture.started",
      QString("Detecção iniciada; %1 de %2 fontes selecionadas conectadas.")
        .arg(int(attached_.size()))
        .arg(selectedCount));
  }

  void syncAutoCapture()
  {
    const bool requested =
      (obs_frontend_streaming_active() && autoStream_->isChecked()) ||
      (obs_frontend_recording_active() && autoRecord_->isChecked());
    if (requested && paired_ && !capturing_.load()) {
      autoStarted_ = true;
      beginCapture();
    } else if (!requested && autoStarted_) {
      autoStarted_ = false;
      stopCapture();
    }
  }

  void stopCapture()
  {
    const bool wasCapturing = capturing_.exchange(false);
    updatePhraseControls();
    detachSources();
    if (capture_) capture_->setText("Iniciar detecção");
    if (audioStatus_) audioStatus_->setText("Áudio: detecção parada.");
    if (transcriptionPreview_)
      transcriptionPreview_->setText(
        debugTranscriptPreview_ ? "Prévia local de transcrição limpa ao parar a detecção."
          : "Prévia local de transcrição desativada.");
    {
      std::lock_guard<std::mutex> lock(audioMutex_);
      audioQueue_.clear();
    }
    if (wasCapturing) logActivity("capture.stopped", "Detecção local parada.");
  }

  void updateAudioStatus()
  {
    if (!audioStatus_) return;
    const auto now = std::chrono::steady_clock::now();
    if (lastAudioStatusUpdate_ != std::chrono::steady_clock::time_point{} &&
        now - lastAudioStatusUpdate_ < std::chrono::seconds(1))
      return;
    lastAudioStatusUpdate_ = now;

    if (!capturing_.load()) {
      audioStatus_->setText("Áudio: detecção parada.");
      return;
    }

    if (!audioHasData_) {
      const auto seconds = std::chrono::duration_cast<std::chrono::seconds>(now - captureStartedAt_).count();
      audioStatus_->setText(seconds >= 3
        ? "Áudio: nenhum bloco recebido; confira a fonte selecionada e o medidor do OBS."
        : "Áudio: aguardando blocos das fontes selecionadas…");
      if (seconds >= 3 && !audioNoSignalLogged_) {
        audioNoSignalLogged_ = true;
        logActivity("audio.no_signal", "Nenhum bloco de áudio chegou das fontes selecionadas.");
      }
      return;
    }

    const auto silenceSeconds = std::chrono::duration_cast<std::chrono::seconds>(now - lastAudioAt_).count();
    if (silenceSeconds > 2) {
      audioStatus_->setText(QString("Áudio: sem blocos há %1 s; último pico %2 dBFS.")
        .arg(silenceSeconds)
        .arg(lastAudioPeakDb_, 0, 'f', 1));
      if (!audioNoSignalLogged_) {
        audioNoSignalLogged_ = true;
        logActivity("audio.no_signal", QString("Áudio interrompido há %1 segundos.").arg(silenceSeconds));
      }
      return;
    }

    uint64_t merged = 0;
    uint64_t separate = 0;
    uint64_t missingTimestamp = 0;
    uint64_t evicted = 0;
    uint64_t deltaTotal = 0;
    uint64_t deltaMax = 0;
    {
      std::lock_guard<std::mutex> lock(audioMutex_);
      merged = audioBlocksMerged_;
      separate = audioBlocksSeparate_;
      missingTimestamp = audioBlocksWithoutTimestamp_;
      evicted = audioQueueEvictions_;
      deltaTotal = audioMergeDeltaTotalNs_;
      deltaMax = audioMergeDeltaMaxNs_;
    }
    const auto averageDeltaMs = merged ? double(deltaTotal) / double(merged) / 1000000.0 : 0.0;
    audioStatus_->setText(QString("Áudio chegando ao agente: %1 blocos · %2 dBFS · OBS: %3 unidos / %4 separados · Δ média/máx %5/%6 ms · timestamps ausentes %7 · blocos expulsos %8.")
      .arg(audioBlocksForwarded_)
      .arg(lastAudioPeakDb_, 0, 'f', 1)
      .arg(merged)
      .arg(separate)
      .arg(averageDeltaMs, 0, 'f', 2)
      .arg(double(deltaMax) / 1000000.0, 0, 'f', 2)
      .arg(missingTimestamp)
      .arg(evicted));
  }

  void flushAudio()
  {
    if (!capturing_.load()) return;
    if (process_->state() != QProcess::Running) {
      updateAudioStatus();
      return;
    }
    std::deque<AudioBlock> pending;
    {
      std::lock_guard<std::mutex> lock(audioMutex_);
      pending.swap(audioQueue_);
    }
    for (const auto &block : pending) {
      if (process_->bytesToWrite() > 512 * 1024) {
        status_->setText("Pipe do agente atrasado; áudio atual foi descartado.");
        if (!audioBacklogged_) {
          audioBacklogged_ = true;
          logActivity("audio.pipe_backlog", "Pipe local excedeu o limite; blocos atuais foram descartados.");
        }
        break;
      }
      audioBacklogged_ = false;
      QByteArray frame;
      frame.resize(16 + int(block.samples.size() * sizeof(float)));
      const uint32_t rate = block.sampleRate;
      const uint32_t count = uint32_t(block.samples.size());
      memcpy(frame.data(), &rate, sizeof(rate));
      memcpy(frame.data() + 4, &count, sizeof(count));
      memcpy(frame.data() + 8, &block.timestampNs, sizeof(block.timestampNs));
      memcpy(frame.data() + 16, block.samples.data(), block.samples.size() * sizeof(float));
      if (process_->write(frame) != frame.size()) {
        status_->setText("Não foi possível enviar áudio ao agente local.");
        logActivity("audio.pipe_error", "Falha ao enviar um bloco de áudio ao agente local.");
        break;
      }
      if (!audioHasData_) logActivity("audio.received", "Blocos de áudio chegaram das fontes OBS.");
      else if (audioNoSignalLogged_ && audioEverReceived_)
        logActivity("audio.resumed", "O envio de áudio das fontes foi retomado.");
      audioHasData_ = true;
      audioEverReceived_ = true;
      audioNoSignalLogged_ = false;
      lastAudioAt_ = std::chrono::steady_clock::now();
      lastAudioPeakDb_ = block.peak > 0.0f ? std::max(-60.0, 20.0 * std::log10(double(block.peak))) : -60.0;
      ++audioBlocksForwarded_;
    }
    updateAudioStatus();
  }

  void reportScenes()
  {
    if (!remote_->isChecked() || sceneBridge_->state() != QProcess::Running || scenePending_) return;
    obs_frontend_source_list list{};
    obs_frontend_get_scenes(&list);
    QJsonArray scenes;
    for (size_t i = 0; i < list.sources.num; ++i) {
      auto *source = list.sources.array[i];
      scenes.append(QJsonObject{{"id", QString::fromUtf8(obs_source_get_uuid(source))},
                                {"name", QString::fromUtf8(obs_source_get_name(source)).left(256)}});
    }
    obs_frontend_source_list_free(&list);
    if (scenes.size() > 200) {
      remote_->setChecked(false);
      remoteStatus_->setText("O controle aceita até 200 cenas.");
      return;
    }
    auto *active = obs_frontend_get_current_scene();
    const QJsonValue activeId = active ? QJsonValue(QString::fromUtf8(obs_source_get_uuid(active))) : QJsonValue(QJsonValue::Null);
    if (active) obs_source_release(active);
    const QJsonObject state{{"instanceId", sceneInstance_}, {"scenes", scenes}, {"activeId", activeId}};
    const auto line = QJsonDocument(state).toJson(QJsonDocument::Compact) + '\n';
    sceneSent_.start();
    scenePending_ = sceneBridge_->write(line) == line.size();
  }

  void receiveSceneCommand()
  {
    while (sceneBridge_->canReadLine()) {
      const auto message = QJsonDocument::fromJson(sceneBridge_->readLine()).object();
      scenePending_ = false;
      if (!remote_->isChecked()) continue;
      if (message.value("instanceId").toString() != sceneInstance_ || sceneSent_.elapsed() > 3500) {
        remoteStatus_->setText("Sem confirmação do VPN. Reconectando…");
        sceneInstance_ = QUuid::createUuid().toString(QUuid::WithoutBraces);
        continue;
      }
      remoteStatus_->setText("Controle remoto conectado.");
      const QString target = message.value("targetId").toString();
      if (target.isEmpty()) continue;
      obs_frontend_source_list list{};
      obs_frontend_get_scenes(&list);
      for (size_t i = 0; i < list.sources.num; ++i) {
        auto *source = list.sources.array[i];
        if (QString::fromUtf8(obs_source_get_uuid(source)) == target) {
          obs_frontend_set_current_scene(source);
          break;
        }
      }
      obs_frontend_source_list_free(&list);
    }
  }

  void addOverlayScene()
  {
    if (sourceUrl_.isEmpty()) return;
    auto *current = obs_frontend_get_current_scene();
    if (!current) return;
    auto *scene = obs_scene_from_source(current);
    auto *settings = obs_data_create();
    obs_data_set_string(settings, "url", sourceUrl_.toUtf8().constData());
    obs_video_info info{};
    const bool video = obs_get_video_info(&info);
    obs_data_set_int(settings, "width", video ? info.base_width : 1920);
    obs_data_set_int(settings, "height", video ? info.base_height : 1080);
    obs_data_set_bool(settings, "vpn_managed", true);
    auto *browser = obs_get_source_by_name("Fonte VPN");
    auto *previous = browser ? obs_source_get_settings(browser) : nullptr;
    const bool managed = previous && obs_data_get_bool(previous, "vpn_managed");
    if (previous) obs_data_release(previous);
    if (browser && (!managed || std::strcmp(obs_source_get_id(browser), "browser_source") != 0)) {
      status_->setText("Já existe outra fonte chamada Fonte VPN.");
    } else if (scene) {
      if (browser) obs_source_update(browser, settings);
      else browser = obs_source_create("browser_source", "Fonte VPN", settings, nullptr);
      if (browser && (obs_scene_find_source(scene, "Fonte VPN") || obs_scene_add(scene, browser)))
        status_->setText("Fonte VPN pronta na cena atual.");
      else status_->setText("Não foi possível adicionar a Fonte VPN.");
    }
    if (browser) obs_source_release(browser);
    obs_data_release(settings);
    obs_source_release(current);
  }

  QLabel *status_{};
  QLabel *audioStatus_{};
  QLabel *transcriptionPreview_{};
  QLabel *detectionSummary_{};
  QLabel *phraseStatus_{};
  QPushButton *connect_{};
  QPushButton *capture_{};
  QPushButton *disconnect_{};
  QPushButton *addScene_{};
  QPushButton *refreshPhrases_{};
  QPushButton *addPhrase_{};
  QPushButton *savePhrase_{};
  QLineEdit *newPhrase_{};
  QLineEdit *editPhrase_{};
  QListWidget *sources_{};
  QListWidget *phraseList_{};
  QString sourceUrl_;
  QCheckBox *remote_{};
  QLabel *remoteStatus_{};
  QProcess *sceneBridge_{};
  QTimer *sceneTimer_{};
  QString sceneInstance_;
  QElapsedTimer sceneSent_;
  bool scenePending_{};
  QTabWidget *tabs_{};
  QCheckBox *autoStream_{};
  QCheckBox *autoRecord_{};
  QCheckBox *phraseEnabled_{};
  QComboBox *model_{};
  QPlainTextEdit *activityLog_{};
  QProcess *process_{};
  QProcess *phraseProcess_{};
  QTimer *flushTimer_{};
  QByteArray outputBuffer_;
  std::atomic_bool capturing_{};
  bool paired_{};
  bool sourceRefreshPending_{};
  bool triggerSessionAvailable_{};
  bool phraseCommandInFlight_{};
  bool restartAfterPhraseCommand_{};
  bool autoStarted_{};
  bool audioHasData_{};
  bool audioEverReceived_{};
  bool audioNoSignalLogged_{};
  bool audioBacklogged_{};
  bool debugTranscriptPreview_{};
  int detectionCount_{};
  int activePhraseCount_{};
  uint64_t analyzedChunks_{};
  double lastInferenceRealTimeFactor_{};
  double lastProcessingRealTimeFactor_{};
  double lastAudioAgeSeconds_{};
  double totalAudioSeconds_{};
  double totalInferenceSeconds_{};
  double totalProcessingSeconds_{};
  uint64_t transcribedSegments_{};
  uint64_t transcriptCharacters_{};
  uint64_t textPhraseMatches_{};
  uint64_t wordTimestampPhraseMatches_{};
  uint64_t wordTimestampFallbacks_{};
  QString lastModel_;
  QDateTime lastAnalyzedAt_;
  QDateTime lastDetectionAt_;
  uint64_t audioBlocksForwarded_{};
  double lastAudioPeakDb_{-60.0};
  std::chrono::steady_clock::time_point captureStartedAt_{};
  std::chrono::steady_clock::time_point lastAudioAt_{};
  std::chrono::steady_clock::time_point lastAudioStatusUpdate_{};
  std::mutex audioMutex_;
  std::deque<AudioBlock> audioQueue_;
  uint64_t audioBlocksMerged_{};
  uint64_t audioBlocksSeparate_{};
  uint64_t audioBlocksWithoutTimestamp_{};
  uint64_t audioQueueEvictions_{};
  uint64_t audioMergeDeltaTotalNs_{};
  uint64_t audioMergeDeltaMaxNs_{};
  std::vector<obs_source_t *> attached_;
};

VpnDock *dock{};

void frontendEvent(enum obs_frontend_event event, void *)
{
  if (!dock) return;
  QMetaObject::invokeMethod(dock, [event] { if (dock) dock->handleObsEvent(event); }, Qt::QueuedConnection);
}
} // namespace

bool obs_module_load(void)
{
  dock = new VpnDock();
  if (!obs_frontend_add_dock_by_id("vpn-obs", "VPN", dock)) {
    delete dock;
    dock = nullptr;
    return false;
  }
  obs_frontend_add_event_callback(frontendEvent, nullptr);
  blog(LOG_INFO, "VPN OBS plugin loaded");
  return true;
}

void obs_module_unload(void)
{
  obs_frontend_remove_event_callback(frontendEvent, nullptr);
  if (!dock) return;
  dock = nullptr;
  obs_frontend_remove_dock("vpn-obs");
}
