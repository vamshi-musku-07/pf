import { useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { sports, types } from "./sports";
import { venues } from "./courts";
import { dayName, clock, nextSlot, when } from "./fixtures";
import { Versus } from "./HeadToHead";
import { Button, Field, Heading, Options, Page, T, pulse, useAction, useMatch } from "./ui";

function Schedule({ at, setAt, duration, setDuration }) {
  const d = new Date(at);
  const days = Array.from({ length: 7 }, (_, i) => nextSlot(i, 23, 59));
  const slots = [6, 8, 10, 12, 15, 17, 18, 19, 20, 21, 22].map((hour) =>
    new Date(at).setHours(hour, 0, 0, 0),
  );
  if (!slots.includes(at)) slots.push(at);
  return (
    <>
      <Options
        title="Date"
        values={days}
        format={dayName}
        value={days.find((t) => dayName(t) === dayName(at))}
        onChange={(t) => setAt(new Date(t).setHours(d.getHours(), d.getMinutes(), 0, 0))}
      />
      <Options
        title="Start time"
        values={slots.sort((a, b) => a - b)}
        format={clock}
        value={at}
        onChange={setAt}
      />
      <Options
        title="Duration"
        values={[30, 60, 90, 120]}
        format={(n) => n + " min"}
        value={duration}
        onChange={setDuration}
      />
    </>
  );
}

export default function Setup({ route, navigation }) {
  const host = route.name === "Host",
    rescheduling = route.name === "Reschedule";
  const { sport, filters, area, api, player, state, selectSport, setTab, reduced } = useMatch();
  const match = rescheduling ? state.challenges.find((c) => c.id === route.params.id) : null;
  const p = !host && !rescheduling ? player(route.params.id) : null;
  const [game, setGame] = useState(sport);
  const [type, setType] = useState(filters.type);
  const [format, setFormat] = useState(filters.format);
  const [at, setAt] = useState(
    match?.at ||
      nextSlot(
        filters.day === "Tomorrow" ? 1 : 0,
        { Morning: 8, Afternoon: 15, Evening: 19 }[filters.period],
      ),
  );
  const [duration, setDuration] = useState(match?.duration || 60);
  const [venue, setVenue] = useState(0);
  const [split, setSplit] = useState("50 / 50");
  const [message, write] = useState("");
  const [capacity, setCapacity] = useState("4");
  const [cost, setCost] = useState("150");
  const [level, setLevel] = useState("All levels");
  const [visibility, setVisibility] = useState("Public");
  const [sent, setSent] = useState(false);
  const { busy, run } = useAction();
  const courts = venues(game, area);
  const invalid =
    at <= Date.now()
      ? "Select a future time."
      : host && (!/^\d+$/.test(capacity) || Number(capacity) < 2 || Number(capacity) > 30)
        ? "Choose 2 to 30 players."
        : host && (!/^\d+$/.test(cost) || Number(cost) > 10000)
          ? "Enter a cost between ₹0 and ₹10,000."
          : "";
  const submit = () => {
    if (rescheduling)
      return run(
        () => api.rescheduleChallenge(match.id, { at, duration }),
        (m) => {
          if (m.status === "Sent") navigation.replace("Invitations", { status: "Sent" });
          else navigation.goBack();
        },
      );
    const data = { sport: game.name, format, at, duration, venue: courts[venue] };
    if (host)
      return run(
        () =>
          api.createOpenGame({
            ...data,
            capacity: Number(capacity),
            cost: Number(cost),
            level,
            visibility,
          }),
        () => {
          selectSport(game);
          setTab("Open Games");
          navigation.popToTop();
          pulse();
        },
      );
    run(
      () => api.sendChallenge({ ...data, opponent: p.id, type, split, message: message.trim() }),
      () => {
        pulse();
        setSent(true);
      },
    );
  };
  if (sent)
    return (
      <Page
        title="Challenge sent"
        center
        footer={
          <Button onPress={() => navigation.replace("Invitations", { status: "Sent" })}>
            View sent challenges
          </Button>
        }
      >
        <Animated.View
          entering={reduced ? undefined : FadeIn.duration(260)}
          style={{ alignItems: "center", gap: 16 }}
        >
          <View style={{ width: "100%" }}>
            <Versus opponent={p} />
          </View>
          <Heading size={30}>CHALLENGE SENT</Heading>
          <T face="bold">
            {type} · {format} · {duration} min
          </T>
          <T dim>{when(at)}</T>
        </Animated.View>
      </Page>
    );
  return (
    <Page
      title={host ? "Host a game" : rescheduling ? "Reschedule" : "Challenge player"}
      footer={
        <>
          {!!invalid && <T>{invalid}</T>}
          <Button disabled={!!invalid} busy={busy} onPress={submit}>
            {host ? "Create game" : rescheduling ? "Confirm new time" : "Send Challenge"}
          </Button>
        </>
      }
    >
      {p && <Versus opponent={p} />}
      {host && (
        <Options
          title="Sport"
          values={sports.map((s) => s.name)}
          value={game.name}
          onChange={(v) => {
            const next = sports.find((s) => s.name === v);
            setGame(next);
            setFormat(next.formats[0]);
            setCapacity(String([4, 12, 14, 6, 4, 4, 12][next.index]));
          }}
        />
      )}
      {p && (
        <Options title={game.name + " · Match type"} values={types} value={type} onChange={setType} />
      )}
      {!rescheduling && (
        <Options title="Format" values={game.formats} value={format} onChange={setFormat} />
      )}
      <Schedule {...{ at, setAt, duration, setDuration }} />
      {!rescheduling && (
        <Options
          title={host ? "Venue" : "Preferred court"}
          values={[0, 1, 2]}
          value={venue}
          format={(i) => courts[i].name}
          onChange={setVenue}
        />
      )}
      {p && (
        <>
          <Options
            title="Payment split"
            values={["50 / 50", "I pay", "Opponent pays"]}
            value={split}
            onChange={setSplit}
          />
          <Field
            label="Message (optional)"
            placeholder="Ready for a game?"
            value={message}
            onChangeText={write}
            maxLength={240}
            multiline
          />
        </>
      )}
      {host && (
        <>
          <Field
            label="Players including you"
            value={capacity}
            keyboardType="number-pad"
            onChangeText={setCapacity}
          />
          <Options
            title="Skill level"
            values={["All levels", "Beginner", "Intermediate", "Advanced"]}
            value={level}
            onChange={setLevel}
          />
          <Field
            label="Cost per player (₹)"
            value={cost}
            keyboardType="number-pad"
            onChangeText={setCost}
          />
          <Options
            title="Visibility"
            values={["Public", "Private"]}
            value={visibility}
            onChange={setVisibility}
          />
        </>
      )}
    </Page>
  );
}
