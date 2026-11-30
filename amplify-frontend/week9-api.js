"use strict";

const apiForm = shiftSwapForm;

apiForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  updateOvertimeMessage();
  updateShiftTimeMessage();

  // Block invalid shift times before contacting the server.
  if (
    !isShiftTimeValid(
      requesterStartInput.value,
      requesterEndInput.value
    )
  ) {
    formMessage.textContent =
      "Correct the requester shift times before submitting.";
    requesterEndInput.focus();
    return;
  }

  if (
    !isShiftTimeValid(
      targetStartInput.value,
      targetEndInput.value
    )
  ) {
    formMessage.textContent =
      "Correct the receiving employee shift times before submitting.";
    targetEndInput.focus();
    return;
  }

  const fields = new FormData(apiForm);

  // Map the HTML field names to the backend's expected names.
  const data = {
    requestingEmployeeId: fields.get("requester_employee_id"),
    receivingEmployeeId: fields.get("target_employee_id"),
    requesterStart: requesterStartInput.value,
    requesterEnd: requesterEndInput.value,
    receivingStart: targetStartInput.value,
    receivingEnd: targetEndInput.value,
    receivingWeeklyHours: Number(weeklyHoursInput.value)
  };

  formMessage.textContent = "Submitting shift-swap request...";

  try {
    const response = await fetch("https://abygqwgavh.execute-api.us-east-1.amazonaws.com/api/shift-swaps", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      formMessage.textContent =
        result.message || "The server rejected the request.";
      return;
    }

    if (result.persisted !== true || !result.transactionId) {
      formMessage.textContent = "Could not confirm that the request was saved.";
      return;
    }

    formMessage.textContent =
      `Request ${result.requestId} submitted. ${result.approvalPath} ` +
      `Transaction ID: ${result.transactionId}. Copy this ID to check your status later.`;

    statusTransactionInput.value = result.transactionId;
    statusLookupMessage.textContent = "";
  } catch (error) {
    console.error("API connection error:", error);

    formMessage.textContent =
      "Unable to connect to the server. Please make sure it is running and try again.";
  }
});

const statusLookupForm = document.getElementById("status_lookup_form");
const statusTransactionInput = document.getElementById("status_transaction_id");
const statusLookupMessage = document.getElementById("status_lookup_message");

statusLookupForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const transactionId = statusTransactionInput.value.trim();
  if (!transactionId) {
    statusLookupMessage.textContent = "Enter a transaction ID.";
    return;
  }

  statusLookupMessage.textContent = "Looking up your request...";

  try {
    const response = await fetch(
      `https://abygqwgavh.execute-api.us-east-1.amazonaws.com/api/shift-swaps/${encodeURIComponent(transactionId)}`
    );

    if (response.status === 404) {
      statusLookupMessage.textContent = "No request found for that transaction ID.";
      return;
    }

    const result = await response.json();
    if (!response.ok || !result.success || !result.transaction) {
      statusLookupMessage.textContent = "Could not look up the request. Please try again.";
      return;
    }

    const { status, approvalPath } = result.transaction;
    statusLookupMessage.textContent = `Status: ${status}. ${approvalPath}`;
  } catch (error) {
    console.error("Status lookup error:", error);
    statusLookupMessage.textContent = "Could not connect to the server. Please try again.";
  }
});