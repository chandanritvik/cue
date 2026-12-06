import {
  Cell,
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BarChart3,
  Clock,
  Gauge,
  Monitor,
  MousePointerClick,
  Sparkles,
  Users,
  Video,
  Zap,
} from "lucide-react";
import type { ComputedReport } from "@shared/types";
import { Badge, Card, CardHeader, EmptyState, Progress, Stat } from "@/components/ui";
import { formatDuration, percent } from "@/lib/utils";

const PIE_COLORS = ["#6C5CE7", "#22B8CF", "#F59E0B", "#10B981", "#EF4444", "#8B5CF6"];

function completionTone(value: number): "success" | "warning" | "danger" {
  if (value >= 85) return "success";
  if (value >= 60) return "warning";
  return "danger";
}

export function ReportView({
  report,
  compact = false,
}: {
  report: ComputedReport;
  compact?: boolean;
}) {
  if (report.totals.participants === 0) {
    return (
      <Card>
        <EmptyState
          icon={BarChart3}
          title="No responses to analyse yet"
          description="As soon as participants finish the study, task success, timing, effort and friction will appear here."
        />
      </Card>
    );
  }

  const attributedFriction = report.steps.reduce(
    (sum, step) => sum + step.friction.rageClicks + step.friction.deadClicks,
    0,
  );
  const unattributedFriction = Math.max(0, report.frictionTotal - attributedFriction);

  const devices = Object.entries(report.devices).map(([name, value]) => ({
    name: name === "unknown" ? "Unknown" : name[0]!.toUpperCase() + name.slice(1),
    value,
  }));

  const timeData = report.steps
    .filter((step) => step.medianDurationMs !== null)
    .map((step) => ({
      name: step.title.length > 28 ? `${step.title.slice(0, 27)}…` : step.title,
      seconds: Math.round((step.medianDurationMs ?? 0) / 100) / 10,
    }));

  return (
    <div className="space-y-4">
      <div
        className={
          compact
            ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        }
      >
        <Stat
          label="Participants"
          value={report.totals.participants}
          hint={`${report.totals.completed} completed`}
          icon={Users}
          tone="brand"
        />
        <Stat
          label="Completion rate"
          value={percent(report.totals.completionRate)}
          hint="Finished the whole study"
          icon={BarChart3}
          tone={report.totals.completionRate >= 60 ? "success" : "warning"}
        />
        <Stat
          label="Median length"
          value={formatDuration(report.totals.medianDurationMs)}
          hint={
            report.totals.averageDurationMs
              ? `Mean ${formatDuration(report.totals.averageDurationMs)}`
              : undefined
          }
          icon={Clock}
        />
        <Stat
          label="Recordings"
          value={report.totals.recordings}
          hint={`${report.frictionTotal} friction events`}
          icon={Video}
          tone={report.frictionTotal > 0 ? "warning" : undefined}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="self-start overflow-hidden">
          <CardHeader
            title="Task performance"
            description="Completion, time on task and perceived ease."
            icon={Gauge}
          />
          <div className="space-y-4 p-5">
            {report.steps.length === 0 ? (
              <p className="text-sm text-muted">No tasks in this study.</p>
            ) : (
              report.steps.map((step) => (
                <div key={step.stepId}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <p className="truncate text-[13px] font-medium text-ink">{step.title}</p>
                    <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted">
                      <span>{percent(step.completionRate)}</span>
                      <span className="text-faint">·</span>
                      <span>
                        {step.medianDurationMs !== null
                          ? formatDuration(step.medianDurationMs)
                          : "—"}{" "}
                        median
                      </span>
                      <span className="text-faint">·</span>
                      <span>
                        {step.averageEase !== null ? `${step.averageEase}/7 ease` : "no ease"}
                      </span>
                    </div>
                  </div>
                  <Progress
                    value={step.completionRate}
                    tone={completionTone(step.completionRate)}
                  />
                  <div className="mt-1 flex flex-wrap gap-3 text-[10.5px] text-faint">
                    <span>{step.completed} completed</span>
                    <span>{step.abandoned} gave up</span>
                    {step.friction.rageClicks > 0 ? (
                      <span className="text-danger">{step.friction.rageClicks} rage clicks</span>
                    ) : null}
                    {step.friction.deadClicks > 0 ? (
                      <span className="text-warning">{step.friction.deadClicks} dead clicks</span>
                    ) : null}
                    {step.friction.tabSwitches > 0 ? (
                      <span>{step.friction.tabSwitches} tab switches</span>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader
              title="Devices"
              description="Coarse, privacy-preserving metadata."
              icon={Monitor}
            />
            <div className="p-4">
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={devices}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={64}
                      paddingAngle={devices.length > 1 ? 3 : 0}
                      strokeWidth={0}
                    >
                      {devices.map((entry, index) => (
                        <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "var(--panel)",
                        border: "1px solid var(--line)",
                        borderRadius: 10,
                        fontSize: 12,
                        color: "var(--ink)",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-1.5">
                {devices.map((device, index) => (
                  <li key={device.name} className="flex items-center justify-between text-[12px]">
                    <span className="flex items-center gap-2 text-muted">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ background: PIE_COLORS[index % PIE_COLORS.length] }}
                      />
                      {device.name}
                    </span>
                    <span className="font-medium text-ink">{device.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Browsers" icon={MousePointerClick} />
            <ul className="divide-y divide-line">
              {Object.entries(report.browsers).map(([browser, count]) => (
                <li
                  key={browser}
                  className="flex items-center justify-between px-4 py-2 text-[12px]"
                >
                  <span className="text-muted">{browser}</span>
                  <span className="font-medium text-ink">{count}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {timeData.length > 0 ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Time on task"
            description="Median seconds to complete each task."
            icon={Clock}
          />
          <div className="p-4" style={{ height: Math.max(180, timeData.length * 56) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={timeData}
                layout="vertical"
                margin={{ left: 8, right: 24, top: 4, bottom: 4 }}
              >
                <CartesianGrid horizontal={false} stroke="var(--line)" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: "var(--muted)" }}
                  axisLine={false}
                  tickLine={false}
                  unit="s"
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={190}
                  tick={{ fontSize: 11, fill: "var(--muted)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "var(--panel-2)" }}
                  contentStyle={{
                    background: "var(--panel)",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    fontSize: 12,
                    color: "var(--ink)",
                  }}
                  formatter={(value) => [`${value}s`, "Median"]}
                />
                <Bar dataKey="seconds" fill="var(--brand)" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader
            title="Friction signals"
            description="Interactions that often precede confusion."
            icon={Zap}
          />
          {report.frictionTotal === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-muted">
              No rage clicks or dead clicks were recorded. Lower friction usually means a clearer
              flow.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {report.steps
                .filter((step) => step.friction.rageClicks + step.friction.deadClicks > 0)
                .sort(
                  (a, b) =>
                    b.friction.rageClicks +
                    b.friction.deadClicks -
                    (a.friction.rageClicks + a.friction.deadClicks),
                )
                .map((step) => (
                  <div
                    key={step.stepId}
                    className="flex items-center justify-between gap-3 px-5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-ink">{step.title}</p>
                      <p className="text-[10.5px] text-faint">
                        {step.attempts} attempt{step.attempts === 1 ? "" : "s"}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {step.friction.rageClicks > 0 ? (
                        <Badge tone="danger">{step.friction.rageClicks} rage</Badge>
                      ) : null}
                      {step.friction.deadClicks > 0 ? (
                        <Badge tone="warning">{step.friction.deadClicks} dead</Badge>
                      ) : null}
                    </div>
                  </div>
                ))}
              {unattributedFriction > 0 ? (
                <div className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] text-ink">Between tasks / overlay</p>
                    <p className="text-[10.5px] text-faint">
                      Events not attached to a specific step
                    </p>
                  </div>
                  <Badge tone="warning">{unattributedFriction} unassigned</Badge>
                </div>
              ) : null}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader
            title="Question results"
            description="Scale answers average; choices are counted."
            icon={Sparkles}
          />
          {report.questions.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-muted">
              No questions in this study.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {report.questions.map((question) => (
                <div key={question.stepId} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[12.5px] font-medium text-ink">{question.title}</p>
                    <span className="shrink-0 text-[11px] text-faint">
                      {question.responses} response{question.responses === 1 ? "" : "s"}
                    </span>
                  </div>
                  {question.average !== null && question.average !== undefined ? (
                    <p className="mt-1 text-[11px] text-muted">Average {question.average}</p>
                  ) : null}
                  {question.distribution && question.distribution.length > 0 ? (
                    <div className="mt-2 space-y-1.5">
                      {question.distribution.slice(0, 8).map((item) => {
                        const max = Math.max(...question.distribution!.map((entry) => entry.count));
                        return (
                          <div key={item.label} className="flex items-center gap-2">
                            <span
                              className="w-28 shrink-0 truncate text-[11px] text-muted"
                              title={item.label}
                            >
                              {item.label}
                            </span>
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2">
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${max > 0 ? (item.count / max) * 100 : 0}%` }}
                              />
                            </div>
                            <span className="w-6 text-right text-[10.5px] text-faint">
                              {item.count}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {question.answers && question.answers.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {question.answers.slice(0, 4).map((answer, index) => (
                        <li
                          key={index}
                          className="border-l-2 border-line pl-2 text-[11.5px] leading-relaxed text-muted"
                        >
                          “{answer.length > 220 ? `${answer.slice(0, 219)}…` : answer}”
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <p className="text-[11px] leading-relaxed text-faint">
          Generated from {report.totals.participants} session
          {report.totals.participants === 1 ? "" : "s"}. Task durations use the moment a task was
          started or resumed. Ease is the 1–7 single ease question (SEQ): higher is easier. Small
          samples are directional, not statistically significant.
        </p>
      </Card>
    </div>
  );
}
