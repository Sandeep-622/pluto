// Takes the demo server offline or back online, as SWITCH says. This runs on the computer, not on the phone.
const response = http.post(`http://localhost:${CONTROL_PORT}/${SWITCH}`, { body: "" });
if (!response.ok) throw new Error(`The demo server did not go ${SWITCH}.`);
