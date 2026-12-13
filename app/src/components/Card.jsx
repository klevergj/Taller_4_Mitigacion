import React from "react";

function card(props) {
    const safeComment =
        typeof props.comment === "string"
            ? props.comment
            : String(props.comment || "");

    return (
        <div
            style={{
                marginLeft: 700,
                marginRight: 700,
                backgroundColor: "#D5E3E3",
                marginTop: 40,
            }}
        >
            <h3>{safeComment}</h3>
        </div>
    );
}

export default card;
